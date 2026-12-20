"""Phase 5 unit tests: Strands / Bedrock Converse travel advisor tools, handler, and fallback."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path
from typing import Any

SRC_DIR = str(Path(__file__).resolve().parents[1] / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from advisor.agent import KohraTravelAdvisor, build_deterministic_advice  # noqa: E402
from advisor.tools import (  # noqa: E402
    inspect_backup_options,
    inspect_journey_summary,
    inspect_station_transfer_guide,
)
from common.config import Settings  # noqa: E402
from handlers.api_handlers import advise_handler  # noqa: E402
from handlers.http_utils import build_runtime  # noqa: E402


SAMPLE_ANALYSIS: dict[str, Any] = {
    "prediction": {
        "train_number": "12418",
        "train_name": "Prayagraj Express",
        "boarding_station": "NDLS",
        "alighting_station": "PRYJ",
        "travel_date": "2026-12-20",
        "scheduled_departure_iso": "2026-12-20T22:10",
        "scheduled_arrival_iso": "2026-12-21T07:00",
        "predicted_arrival_p50_iso": "2026-12-21T09:15",
        "predicted_arrival_p85_iso": "2026-12-21T10:30",
        "total_p25_min": 85,
        "total_p50_min": 135,
        "total_p85_min": 210,
        "origin_spillover_min": 65,
        "is_fresh_origin_rake": False,
        "min_route_visibility_m": 160.0,
        "stop_fog_trace": [
            {"station": "NDLS", "time_iso": "2026-12-20T22:10", "visibility_m": 600.0},
            {"station": "CNB", "time_iso": "2026-12-21T04:15", "visibility_m": 160.0},
            {"station": "PRYJ", "time_iso": "2026-12-21T07:00", "visibility_m": 240.0},
        ],
    },
    "connection_risk": {
        "connection_mode": "TRAIN",
        "connection_label": "15003 Chauri Chaura Express",
        "connection_departure_iso": "2026-12-21T08:15",
        "min_transfer_required_min": 30,
        "predicted_slack_p50_min": -90,
        "miss_probability_pct": 88,
        "risk_level": "CRITICAL",
        "should_alert_before_leaving": True,
    },
    "alternatives": [
        {
            "category": "FRESH_RAKE_LEG1",
            "title": "Take 22436 Vande Bharat Express",
            "departure_iso": "2026-12-20T06:00",
            "arrival_iso": "2026-12-20T12:08",
            "predicted_delay_p50_min": 25,
            "new_miss_probability_pct": 8,
            "new_risk_level": "SAFE",
            "reason": "Daytime fresh-origin train with lighter fog exposure.",
        }
    ],
}


class FakeBedrockConverseClient:
    """Simulates a 2-turn Bedrock Converse tool-calling exchange."""

    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.calls: list[dict[str, Any]] = []

    def converse(self, **kwargs: Any) -> dict[str, Any]:
        snapshot = {**kwargs, "messages": list(kwargs.get("messages", []))}
        self.calls.append(snapshot)
        if self.fail:
            raise RuntimeError("Bedrock temporarily unavailable")

        # Turn 1: request Kohra domain tool execution
        if len(self.calls) == 1:
            return {
                "stopReason": "tool_use",
                "output": {
                    "message": {
                        "role": "assistant",
                        "content": [
                            {
                                "toolUse": {
                                    "toolUseId": "tu-1",
                                    "name": "inspect_journey_summary",
                                    "input": {},
                                }
                            },
                            {
                                "toolUse": {
                                    "toolUseId": "tu-2",
                                    "name": "inspect_station_transfer_guide",
                                    "input": {"station_code": "PRYJ", "connection_mode": "TRAIN"},
                                }
                            },
                        ],
                    }
                },
            }

        # Turn 2: return structured JSON inside markdown fences to verify parser resilience
        payload = {
            "headline": "Switch before leaving New Delhi to save your Prayagraj connection",
            "tips": [
                {
                    "category": "timing",
                    "title": "Hold off heading to New Delhi",
                    "body": "Incoming coaches are already ~1h 5m behind, so departure may shift.",
                },
                {
                    "category": "backup",
                    "title": "Vande Bharat protects your onward train",
                    "body": "Take 22436 Vande Bharat Express to cut your miss risk down to 8%.",
                },
                {
                    "category": "comfort",
                    "title": "Heavy fog around Kanpur at 4 AM",
                    "body": "Pack warm layers and use the Civil Lines AC Waiting Hall at Prayagraj.",
                },
            ],
            "answer": "Yes, switching to 22436 Vande Bharat Express is strongly recommended since your current train has an 88% miss risk.",
            "suggested_questions": [
                "Should I switch to the backup train?",
                "How dense is fog near Kanpur?",
                "Where can I wait at Prayagraj?",
            ],
        }
        return {
            "stopReason": "end_turn",
            "output": {
                "message": {
                    "role": "assistant",
                    "content": [{"text": f"```json\n{json.dumps(payload)}\n```"}],
                }
            },
        }


class Phase5AdvisorTests(unittest.TestCase):
    def test_domain_tools_extract_real_journey_facts(self) -> None:
        summary = inspect_journey_summary(SAMPLE_ANALYSIS)
        self.assertEqual(summary["worst_fog_station"], "CNB")
        self.assertEqual(summary["expected_delay_min"], 135)
        self.assertEqual(summary["risk_level"], "CRITICAL")

        backups = inspect_backup_options(SAMPLE_ANALYSIS)
        self.assertEqual(backups["count"], 1)
        self.assertIn("22436", backups["options"][0]["title"])

        ndls_guide = inspect_station_transfer_guide("NDLS", "FLIGHT")
        self.assertEqual(ndls_guide["recommended_transfer_buffer_min"], 120)
        self.assertIn("Airport Express Metro", ndls_guide["airport_transfer"])

        unknown_guide = inspect_station_transfer_guide("ZZZZ", "BUS")
        self.assertEqual(unknown_guide["recommended_transfer_buffer_min"], 45)

    def test_bedrock_converse_tool_calling_loop_succeeds(self) -> None:
        fake = FakeBedrockConverseClient(fail=False)
        advisor = KohraTravelAdvisor(
            region="ap-south-1",
            model_id="apac.amazon.nova-micro-v1:0",
            enabled=True,
            bedrock_client=fake,
        )
        res = advisor.advise(
            analysis=SAMPLE_ANALYSIS,
            question="Should I switch to the backup train?",
            station_names={"NDLS": "New Delhi", "CNB": "Kanpur Central", "PRYJ": "Prayagraj Jn"},
        )
        self.assertEqual(res.advisor_engine, "bedrock_converse")
        self.assertEqual(len(fake.calls), 2)
        self.assertEqual(len(res.tips), 3)
        self.assertIsNotNone(res.answer)
        self.assertIn("22436", res.answer or "")
        # Ensure toolResult blocks were returned back to Bedrock on turn 2
        turn2_messages = fake.calls[1]["messages"]
        self.assertEqual(turn2_messages[-1]["role"], "user")
        self.assertEqual(len(turn2_messages[-1]["content"]), 2)

    def test_graceful_fallback_on_bedrock_error_returns_3_tailored_tips(self) -> None:
        fake = FakeBedrockConverseClient(fail=True)
        advisor = KohraTravelAdvisor(enabled=True, bedrock_client=fake)
        res = advisor.advise(
            analysis=SAMPLE_ANALYSIS,
            question="Where is fog heaviest?",
            station_names={"NDLS": "New Delhi", "CNB": "Kanpur Central", "PRYJ": "Prayagraj Jn"},
        )
        self.assertEqual(res.advisor_engine, "route_smart_fallback")
        self.assertEqual(len(res.tips), 3)
        self.assertEqual(len(res.suggested_questions), 3)
        self.assertIn("Kanpur Central", res.answer or "")

    def test_deterministic_advice_answers_multiple_intents(self) -> None:
        res_leave = build_deterministic_advice(
            SAMPLE_ANALYSIS,
            question="When should I leave home?",
            station_names={"NDLS": "New Delhi", "PRYJ": "Prayagraj Jn"},
        )
        self.assertIn("Hold off", res_leave.answer or "")

        res_no_q = build_deterministic_advice(SAMPLE_ANALYSIS, question=None)
        self.assertIsNone(res_no_q.answer)
        self.assertEqual(len(res_no_q.tips), 3)

    def test_off_topic_guardrail_declines_unrelated_questions(self) -> None:
        res_off = build_deterministic_advice(
            SAMPLE_ANALYSIS,
            question="Write a Python script to sort a list",
            station_names={"NDLS": "New Delhi", "PRYJ": "Prayagraj Jn"},
        )
        self.assertIn("only help with questions about your train journey", res_off.answer or "")
        self.assertEqual(len(res_off.tips), 3)

        res_on = build_deterministic_advice(
            SAMPLE_ANALYSIS,
            question="Is it too cold for kids at Prayagraj?",
            station_names={"NDLS": "New Delhi", "PRYJ": "Prayagraj Jn"},
        )
        self.assertNotIn("only help with questions about your train journey", res_on.answer or "")

    def test_advise_http_handler_with_precomputed_analysis_and_validation(self) -> None:
        rt = build_runtime(
            use_memory=True,
            dry_run_alerts=True,
            settings=Settings(data_mode="SIMULATED", advisor_enabled=False),
            force_new=True,
        )
        # Valid precomputed analysis request (0 RailRadar calls)
        resp = advise_handler(
            {
                "body": json.dumps(
                    {
                        "analysis": SAMPLE_ANALYSIS,
                        "question": "Should I switch trains?",
                        "station_names": {"NDLS": "New Delhi", "PRYJ": "Prayagraj Jn"},
                    }
                )
            },
            None,
            runtime=rt,
        )
        self.assertEqual(resp["statusCode"], 200)
        body = json.loads(resp["body"])
        self.assertEqual(len(body["tips"]), 3)
        self.assertIn("22436", body["answer"])

        # Reject overly long question
        bad = advise_handler(
            {"body": json.dumps({"analysis": SAMPLE_ANALYSIS, "question": "x" * 305})},
            None,
            runtime=rt,
        )
        self.assertEqual(bad["statusCode"], 400)

        # Reject empty body
        missing = advise_handler({"body": "{}"}, None, runtime=rt)
        self.assertEqual(missing["statusCode"], 400)

    def test_hindi_advisor_tips_qa_and_guardrail(self) -> None:
        rt = build_runtime(
            use_memory=True,
            dry_run_alerts=True,
            settings=Settings(data_mode="SIMULATED", advisor_enabled=False),
            force_new=True,
        )
        # Hindi travel question via HTTP handler
        resp = advise_handler(
            {
                "body": json.dumps(
                    {
                        "analysis": SAMPLE_ANALYSIS,
                        "question": "क्या मुझे अभी वैकल्पिक ट्रेन लेनी चाहिए?",
                        "language": "hi",
                        "station_names": {"NDLS": "New Delhi", "CNB": "Kanpur Central", "PRYJ": "Prayagraj Jn"},
                    }
                )
            },
            None,
            runtime=rt,
        )
        self.assertEqual(resp["statusCode"], 200)
        body = json.loads(resp["body"])
        self.assertEqual(len(body["tips"]), 3)
        self.assertIn("प्रयागराज", body["headline"])
        self.assertIn("22436", body["answer"])

        # Hindi off-topic guardrail
        off = build_deterministic_advice(
            SAMPLE_ANALYSIS,
            question="पायथन में सॉर्टिंग कोड लिखो",
            language="hi",
        )
        self.assertIn("मैं केवल आपकी ट्रेन यात्रा", off.answer or "")

        # Verify Bedrock prompt includes Hindi language requirement
        fake = FakeBedrockConverseClient(fail=False)
        advisor = KohraTravelAdvisor(enabled=True, bedrock_client=fake)
        advisor.advise(SAMPLE_ANALYSIS, question="कब निकलूं?", language="hi")
        prompt_text = fake.calls[0]["messages"][0]["content"][0]["text"]
        self.assertIn("Devanagari", prompt_text)


if __name__ == "__main__":
    unittest.main()
