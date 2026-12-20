"""Unit tests for Phase 3 Lambda handlers, EventBridge Scheduler, and SNS email routing."""

from __future__ import annotations

import json
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

SRC_DIR = str(Path(__file__).resolve().parents[1] / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from common.config import Settings  # noqa: E402
from handlers.api_handlers import (  # noqa: E402
    analyze_handler,
    catalog_handler,
    corridors_status_handler,
    health_handler,
    train_lookup_handler,
    watchlist_handler,
)
from handlers.http_utils import build_runtime  # noqa: E402
from handlers.watcher_handler import lambda_handler as watcher_handler  # noqa: E402
from handlers.weather_ingestor_handler import lambda_handler as weather_handler  # noqa: E402
from watcher.notifier import AlertAndScheduleManager  # noqa: E402

IST = timezone(timedelta(hours=5, minutes=30))


class FakeSNSClient:
    def __init__(self) -> None:
        self.subscriptions: list[dict[str, Any]] = []
        self.published: list[dict[str, Any]] = []

    def list_subscriptions_by_topic(self, TopicArn: str) -> dict[str, Any]:  # noqa: N803
        return {"Subscriptions": list(self.subscriptions)}

    def subscribe(self, **kwargs: Any) -> dict[str, Any]:
        self.subscriptions.append(
            {
                "Protocol": kwargs["Protocol"],
                "Endpoint": kwargs["Endpoint"],
                "SubscriptionArn": "PendingConfirmation",
                "Attributes": kwargs.get("Attributes", {}),
            }
        )
        return {"SubscriptionArn": "PendingConfirmation"}

    def publish(self, **kwargs: Any) -> dict[str, Any]:
        self.published.append(kwargs)
        return {"MessageId": f"msg-{len(self.published)}"}


class FakeSchedulerClient:
    def __init__(self) -> None:
        self.created: list[dict[str, Any]] = []
        self.deleted: list[str] = []

    def create_schedule(self, **kwargs: Any) -> dict[str, Any]:
        self.created.append(kwargs)
        return {"ScheduleArn": f"arn:aws:scheduler:ap-south-1:123:schedule/default/{kwargs['Name']}"}

    def delete_schedule(self, **kwargs: Any) -> dict[str, Any]:
        self.deleted.append(kwargs["Name"])
        return {}


class TestPhase3LambdaHandlers(unittest.TestCase):
    def _make_runtime(self) -> tuple[Any, FakeSNSClient, FakeSchedulerClient]:
        rt = build_runtime(
            use_memory=True,
            dry_run_alerts=False,
            settings=Settings(
                data_mode="SIMULATED",
                alerts_topic_arn="arn:aws:sns:ap-south-1:123456789012:kohra-alerts-dev",
            ),
            force_new=True,
        )
        fake_sns = FakeSNSClient()
        fake_sched = FakeSchedulerClient()
        rt.notifier = AlertAndScheduleManager(
            region="ap-south-1",
            topic_arn="arn:aws:sns:ap-south-1:123456789012:kohra-alerts-dev",
            watcher_function_arn="arn:aws:lambda:ap-south-1:123456789012:function:kohra-watcher-dev",
            scheduler_role_arn="arn:aws:iam::123456789012:role/kohra-scheduler-role",
            sns_client=fake_sns,
            scheduler_client=fake_sched,
            dry_run=False,
        )
        return rt, fake_sns, fake_sched

    def test_health_catalog_and_corridors_status(self) -> None:
        rt, _, _ = self._make_runtime()

        health_resp = health_handler({}, None, runtime=rt)
        self.assertEqual(health_resp["statusCode"], 200)
        health = json.loads(health_resp["body"])
        self.assertEqual(health["status"], "ok")
        self.assertEqual(health["railradar_quota"]["used_this_month"], 0)
        self.assertEqual(health["railradar_quota"]["hard_cap"], 500)

        cat_resp = catalog_handler({}, None, runtime=rt)
        self.assertEqual(cat_resp["statusCode"], 200)
        cat = json.loads(cat_resp["body"])
        self.assertEqual(len(cat["corridors"]), 4)
        self.assertEqual(len(cat["stations"]), 20)
        self.assertEqual(len(cat["trains"]), 40)

        lookup_bad = train_lookup_handler({"pathParameters": {"train_number": "abc"}}, None, runtime=rt)
        self.assertEqual(lookup_bad["statusCode"], 400)
        lookup_ok = train_lookup_handler({"pathParameters": {"train_number": "12418"}}, None, runtime=rt)
        self.assertEqual(lookup_ok["statusCode"], 200)
        self.assertEqual(json.loads(lookup_ok["body"])["train"]["number"], "12418")

        corr_resp = corridors_status_handler(
            {"queryStringParameters": {"scenario": "SEVERE_FOG_WAVE"}}, None, runtime=rt
        )
        self.assertEqual(corr_resp["statusCode"], 200)
        corr = json.loads(corr_resp["body"])
        self.assertEqual(len(corr["corridors"]), 4)
        self.assertEqual(corr["corridors"][0]["fog_level"], "SEVERE")

    def test_analyze_handler_valid_and_invalid(self) -> None:
        rt, _, _ = self._make_runtime()

        bad_resp = analyze_handler({"body": json.dumps({"train_number": "12418"})}, None, runtime=rt)
        self.assertEqual(bad_resp["statusCode"], 400)

        good_payload = {
            "train_number": "12418",
            "boarding_station": "NDLS",
            "alighting_station": "PRYJ",
            "travel_date": "2026-12-20",
            "scenario_override": "SEVERE_FOG_WAVE",
            "connection": {
                "mode": "TRAIN",
                "departure_iso": "2026-12-21T09:15",
                "label": "15003 Chauri Chaura Express",
                "train_number": "15003",
                "destination_station": "BSB",
            },
        }
        good_resp = analyze_handler({"body": json.dumps(good_payload)}, None, runtime=rt)
        self.assertEqual(good_resp["statusCode"], 200)
        body = json.loads(good_resp["body"])
        self.assertEqual(body["connection_risk"]["risk_level"], "CRITICAL")
        self.assertGreaterEqual(len(body["alternatives"]), 1)

    def test_watchlist_eventbridge_and_sns_filter_policy_lifecycle(self) -> None:
        rt, fake_sns, fake_sched = self._make_runtime()

        # Pick a travel date 2 days from now so T-12h, T-6h, T-3h are all strictly in the future
        travel_dt = datetime.now(IST) + timedelta(days=2)
        travel_date = travel_dt.strftime("%Y-%m-%d")
        conn_dep = (travel_dt + timedelta(days=1)).strftime("%Y-%m-%dT09:15")

        create_event = {
            "requestContext": {"http": {"method": "POST"}},
            "headers": {"X-Kohra-Client-Id": "client-owner-12345"},
            "body": json.dumps(
                {
                    "email": "Traveler@Example.com",
                    "train_number": "12418",
                    "boarding_station": "NDLS",
                    "alighting_station": "PRYJ",
                    "travel_date": travel_date,
                    "scenario_override": "SEVERE_FOG_WAVE",
                    "connection": {
                        "mode": "TRAIN",
                        "departure_iso": conn_dep,
                        "label": "15003 Chauri Chaura Express",
                        "train_number": "15003",
                        "destination_station": "BSB",
                    },
                }
            ),
        }
        create_resp = watchlist_handler(create_event, None, runtime=rt)
        self.assertEqual(create_resp["statusCode"], 201)
        created = json.loads(create_resp["body"])
        journey_id = created["journey"]["journey_id"]
        self.assertEqual(created["journey"]["email"], "t***r@example.com")
        self.assertNotIn("owner_id", created["journey"])
        self.assertEqual(create_resp["headers"]["X-Content-Type-Options"], "nosniff")

        # Verify SNS email subscription includes per-recipient FilterPolicy
        self.assertEqual(len(fake_sns.subscriptions), 1)
        self.assertEqual(fake_sns.subscriptions[0]["Endpoint"], "traveler@example.com")
        filter_policy = json.loads(fake_sns.subscriptions[0]["Attributes"]["FilterPolicy"])
        self.assertEqual(filter_policy, {"recipient_email": ["traveler@example.com"]})

        # Verify 3 EventBridge Scheduler one-shot checks (T-12h, T-6h, T-3h) were created
        self.assertEqual(len(fake_sched.created), 3)
        self.assertEqual(fake_sched.created[0]["ActionAfterCompletion"], "DELETE")
        self.assertEqual(fake_sched.created[0]["ScheduleExpressionTimezone"], "Asia/Kolkata")

        # Privacy check: anonymous GET /api/watch without owner header or email returns 0 journeys
        anon_list = watchlist_handler(
            {"requestContext": {"http": {"method": "GET"}}},
            None,
            runtime=rt,
        )
        self.assertEqual(json.loads(anon_list["body"])["count"], 0)

        # Verify GET /api/watch with owner client header lists only their journey (with masked email)
        list_resp = watchlist_handler(
            {
                "requestContext": {"http": {"method": "GET"}},
                "headers": {"X-Kohra-Client-Id": "client-owner-12345"},
            },
            None,
            runtime=rt,
        )
        self.assertEqual(list_resp["statusCode"], 200)
        listed = json.loads(list_resp["body"])
        self.assertEqual(listed["count"], 1)
        self.assertEqual(listed["journeys"][0]["email"], "t***r@example.com")

        # Privacy check: another client cannot trigger or delete someone else's watched journey
        bad_trig = watcher_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "headers": {"X-Kohra-Client-Id": "client-stranger-999"},
                "body": json.dumps({"journey_id": journey_id}),
            },
            None,
            runtime=rt,
        )
        self.assertEqual(bad_trig["statusCode"], 403)

        bad_del = watchlist_handler(
            {
                "requestContext": {"http": {"method": "DELETE"}},
                "headers": {"X-Kohra-Client-Id": "client-stranger-999"},
                "pathParameters": {"journey_id": journey_id},
            },
            None,
            runtime=rt,
        )
        self.assertEqual(bad_del["statusCode"], 403)

        # Trigger JourneyWatcherFn via POST /api/demo/trigger-check as owner -> must publish SNS alert!
        trigger_resp = watcher_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "headers": {"X-Kohra-Client-Id": "client-owner-12345"},
                "body": json.dumps(
                    {
                        "journey_id": journey_id,
                        "check_label": "Demo T-6h Fog Surge",
                        "scenario_override": "SEVERE_FOG_WAVE",
                    }
                ),
            },
            None,
            runtime=rt,
        )
        self.assertEqual(trigger_resp["statusCode"], 200)
        trig = json.loads(trigger_resp["body"])
        self.assertTrue(trig["alert"]["sent"])
        self.assertEqual(len(fake_sns.published), 1)
        self.assertEqual(
            fake_sns.published[0]["MessageAttributes"]["recipient_email"]["StringValue"],
            "traveler@example.com",
        )
        self.assertIn("WHAT TO TAKE INSTEAD", fake_sns.published[0]["Message"])

        # Delete journey as owner -> must remove EventBridge schedules
        del_resp = watchlist_handler(
            {
                "requestContext": {"http": {"method": "DELETE"}},
                "headers": {"X-Kohra-Client-Id": "client-owner-12345"},
                "pathParameters": {"journey_id": journey_id},
            },
            None,
            runtime=rt,
        )
        self.assertEqual(del_resp["statusCode"], 200)
        self.assertEqual(len(fake_sched.deleted), 3)

    def test_hindi_watchlist_publishes_hindi_sns_email_with_ascii_subject(self) -> None:
        rt, fake_sns, _ = self._make_runtime()
        travel_dt = datetime.now(IST) + timedelta(days=2)
        travel_date = travel_dt.strftime("%Y-%m-%d")
        conn_dep = (travel_dt + timedelta(days=1)).strftime("%Y-%m-%dT09:15")

        create_resp = watchlist_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "headers": {"X-Kohra-Client-Id": "client-hindi-1"},
                "body": json.dumps(
                    {
                        "email": "yatri@example.com",
                        "language": "hi",
                        "train_number": "12418",
                        "boarding_station": "NDLS",
                        "alighting_station": "PRYJ",
                        "travel_date": travel_date,
                        "scenario_override": "SEVERE_FOG_WAVE",
                        "connection": {
                            "mode": "TRAIN",
                            "departure_iso": conn_dep,
                            "label": "15003 Chauri Chaura Express",
                            "train_number": "15003",
                            "destination_station": "BSB",
                        },
                    }
                ),
            },
            None,
            runtime=rt,
        )
        self.assertEqual(create_resp["statusCode"], 201)
        journey_id = json.loads(create_resp["body"])["journey"]["journey_id"]

        trig_resp = watcher_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "headers": {"X-Kohra-Client-Id": "client-hindi-1"},
                "body": json.dumps({"journey_id": journey_id, "scenario_override": "SEVERE_FOG_WAVE"}),
            },
            None,
            runtime=rt,
        )
        self.assertEqual(trig_resp["statusCode"], 200)
        self.assertEqual(len(fake_sns.published), 1)
        subject = fake_sns.published[0]["Subject"]
        body = fake_sns.published[0]["Message"]
        # Amazon SNS requires strictly ASCII Subject (<100 chars) while Message supports full UTF-8 Hindi
        self.assertTrue(subject.isascii())
        self.assertLess(len(subject), 100)
        self.assertIn("घर से निकलने से पहले", body)
        self.assertIn("इसके बजाय क्या विकल्प लें", body)

    def test_weather_ingestor_runs_with_zero_railradar_calls(self) -> None:
        rt, _, _ = self._make_runtime()
        # Inject offline stub HTTP client into weather_client so test never touches network
        sample_hourly = {
            "hourly": {
                "time": ["2026-12-20T05:00"],
                "visibility": [120.0],
                "temperature_2m": [6.5],
                "dew_point_2m": [6.1],
                "relative_humidity_2m": [97.0],
                "wind_speed_10m": [3.0],
            }
        }
        rt.weather_client._http_get = lambda url: sample_hourly
        result = weather_handler({}, None, runtime=rt)
        self.assertEqual(result["stations_total"], 20)
        self.assertEqual(result["live_fetched"], 20)
        self.assertEqual(result["railradar_calls_used"], 0)
        self.assertEqual(rt.store.quota_guard.status().used_this_month, 0)


if __name__ == "__main__":
    unittest.main()
