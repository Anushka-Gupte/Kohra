"""Amazon EventBridge Scheduler & SNS email alert dispatcher for Fog Mode (Kohra)."""

from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone
from typing import Any

from analyzer.alternatives import JourneyAnalysisReport

IST = timezone(timedelta(hours=5, minutes=30))


def compute_pre_departure_check_times(
    scheduled_departure_iso: str,
    now_ist: datetime | None = None,
    offsets_hours: tuple[int, ...] = (12, 6, 3),
) -> list[tuple[str, str]]:
    """Return future (label, 'YYYY-MM-DDTHH:MM:SS') check timestamps in Asia/Kolkata."""
    dep_dt = datetime.strptime(scheduled_departure_iso, "%Y-%m-%dT%H:%M").replace(tzinfo=IST)
    ref_now = now_ist or datetime.now(IST)
    checks: list[tuple[str, str]] = []
    for hrs in offsets_hours:
        check_dt = dep_dt - timedelta(hours=hrs)
        if check_dt > ref_now + timedelta(minutes=2):
            checks.append((f"T-{hrs}h", check_dt.strftime("%Y-%m-%dT%H:%M:%S")))
    return checks


STATION_HINDI_NAMES: dict[str, str] = {
    "NDLS": "नई दिल्ली",
    "DLI": "पुरानी दिल्ली",
    "ANVT": "आनंद विहार टर्मिनल",
    "NZM": "हज़रत निज़ामुद्दीन",
    "GZB": "गाज़ियाबाद",
    "CNB": "कानपुर सेंट्रल",
    "PRYJ": "प्रयागराज जं.",
    "ALD": "प्रयागराज जं.",
    "LKO": "लखनऊ चारबाग",
    "BSB": "वाराणसी जं.",
    "BSBS": "बनारस",
    "DDU": "पं. दीनदयाल उपाध्याय जं.",
    "PNBE": "पटना जं.",
    "HWH": "हावड़ा जं.",
    "AGC": "आगरा कैंट",
    "MTJ": "मथुरा जं.",
    "UMB": "अंबाला कैंट",
    "LDH": "लुधियाना जं.",
    "ASR": "अमृतसर जं.",
    "JAT": "जम्मू तवी",
    "SVDK": "श्री माता वैष्णो देवी कटरा",
    "CDG": "चंडीगढ़",
    "JP": "जयपुर जं.",
    "MB": "मुरादाबाद",
    "GKP": "गोरखपुर जं.",
}

HI_WEEKDAYS = ("सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि", "रवि")
HI_MONTHS = ("जन", "फ़र", "मार्च", "अप्रै", "मई", "जून", "जुला", "अग", "सित", "अक्टू", "नव", "दिस")


def _fmt_duration(minutes: int, language: str = "en") -> str:
    mins = max(0, int(round(minutes)))
    if language == "hi":
        if mins < 60:
            return f"{mins} मिनट"
        hrs, rem = divmod(mins, 60)
        return f"{hrs} घं {rem} मि" if rem else f"{hrs} घंटे"
    if mins < 60:
        return f"{mins} min"
    hrs, rem = divmod(mins, 60)
    return f"{hrs}h {rem}m" if rem else f"{hrs} hr"


def _fmt_clock(iso_str: str | None, language: str = "en") -> str:
    if not iso_str:
        return "--:--"
    try:
        dt = datetime.strptime(iso_str[:16], "%Y-%m-%dT%H:%M")
        if language == "hi":
            hr = dt.hour
            period = "सुबह" if 4 <= hr < 12 else "दोपहर" if 12 <= hr < 16 else "शाम" if 16 <= hr < 20 else "रात"
            hr12 = hr % 12 or 12
            return f"{period} {hr12}:{dt.minute:02d}"
        return dt.strftime("%I:%M %p").lstrip("0")
    except ValueError:
        return iso_str


def _fmt_friendly_datetime(iso_str: str | None, language: str = "en") -> str:
    if not iso_str:
        return "--"
    try:
        dt = datetime.strptime(iso_str[:16], "%Y-%m-%dT%H:%M")
        if language == "hi":
            clock = _fmt_clock(iso_str, "hi")
            day_str = f"{HI_WEEKDAYS[dt.weekday()]}, {dt.day} {HI_MONTHS[dt.month - 1]}"
            return f"{clock} · {day_str}"
        clock = dt.strftime("%I:%M %p").lstrip("0")
        day_str = dt.strftime("%a, %d %b").replace(" 0", " ")
        return f"{clock} · {day_str}"
    except ValueError:
        return iso_str


def format_sns_alert_email(
    journey_id: str,
    report: JourneyAnalysisReport,
    check_label: str = "Pre-Departure Check",
    station_names: dict[str, str] | None = None,
    language: str = "en",
) -> tuple[str, str]:
    """Build a warm, passenger-friendly 'Before You Leave Home' Kohra email (EN or HI)."""
    del journey_id, check_label  # Keep email clean and free of internal IDs
    lang = "hi" if str(language or "en").strip().lower().startswith("hi") else "en"
    pred = report.prediction
    risk = report.connection_risk
    names = station_names or {}

    if lang == "hi":
        board_city = STATION_HINDI_NAMES.get(pred.boarding_station) or names.get(
            pred.boarding_station, pred.boarding_station
        )
        alight_city = STATION_HINDI_NAMES.get(pred.alighting_station) or names.get(
            pred.alighting_station, pred.alighting_station
        )
        conn_clock_ascii = _fmt_clock(risk.connection_departure_iso, "en")
        conn_clock_hi = _fmt_clock(risk.connection_departure_iso, "hi")
        delay_text = _fmt_duration(pred.total_p50_min, "hi")
        upper_delay_text = _fmt_duration(pred.total_p85_min, "hi")

        # Amazon SNS Subject must strictly be ASCII (<100 chars); body supports full UTF-8 Hindi
        if risk.risk_level == "CRITICAL":
            subject = f"Kohra Alert (Hindi): High miss risk for {conn_clock_ascii} connection (Train {pred.train_number})"
            intro_risk = f"जिससे आपके {conn_clock_hi} के आगे के कनेक्शन के छूटने का उच्च जोखिम ({risk.miss_probability_pct}%) है।"
            leave_advice = (
                "अभी स्टेशन के लिए न निकलें — घर से निकलने से पहले नीचे दिए गए\n"
                "  सुरक्षित विकल्पों पर विचार करें।"
            )
        elif risk.risk_level == "AT_RISK":
            subject = f"Kohra Update (Hindi): Tight {conn_clock_ascii} connection on Train {pred.train_number}"
            intro_risk = f"जिससे आपके {conn_clock_hi} के आगे के कनेक्शन का समय काफी कम ({risk.miss_probability_pct}% जोखिम) रह गया है।"
            leave_advice = (
                "कैब बुक करने से पहले एक बार फिर जांच लें और रात में कोहरा बढ़ने की स्थिति के लिए\n"
                "  नीचे दिया गया विकल्प तैयार रखें।"
            )
        else:
            subject = f"Kohra Update (Hindi): Your Train {pred.train_number} connection looks safe"
            intro_risk = f"और आपके {conn_clock_hi} के आगे के कनेक्शन के लिए पर्याप्त समय है।"
            leave_advice = "सब ठीक है — आप अपनी योजना के अनुसार स्टेशन के लिए निकल सकते हैं।"

        subject = subject[:99]
        delay_phrase = (
            f"सर्दियों के कोहरे के कारण लगभग {delay_text} देरी से चलने की संभावना है"
            if pred.total_p50_min >= 10
            else "फिलहाल लगभग समय पर चलने की उम्मीद है"
        )

        lines = [
            "कोहरा (Kohra) · घर से निकलने से पहले अपडेट",
            "--------------------------------------------------",
            "",
            "नमस्ते,",
            "",
            f"आपकी ट्रेन {pred.train_number} {pred.train_name} ({board_city} -> {alight_city}) के",
            f"{delay_phrase}, {intro_risk}",
            "",
            "घर से निकलने से पहले सलाह",
            f"  {leave_advice}",
            "",
            "आपकी यात्रा का सारांश",
            f"  ट्रेन              : {pred.train_number} {pred.train_name}",
            f"  रूट               : {board_city} -> {alight_city}",
            f"  निर्धारित आगमन     : {_fmt_friendly_datetime(pred.scheduled_arrival_iso, 'hi')}",
            (
                f"  अनुमानित आगमन      : {_fmt_friendly_datetime(pred.predicted_arrival_p50_iso, 'hi')} (~{delay_text} देरी)"
                if pred.total_p50_min >= 10
                else f"  अनुमानित आगमन      : {_fmt_friendly_datetime(pred.predicted_arrival_p50_iso, 'hi')} (समय पर)"
            ),
        ]

        if pred.total_p85_min > pred.total_p50_min + 15:
            lines.append(
                f"  घने कोहरे में        : {_fmt_clock(pred.predicted_arrival_p85_iso, 'hi')} तक (~{upper_delay_text} देरी)"
            )

        lines.extend(
            [
                f"  आगे का कनेक्शन     : {risk.connection_label} · {_fmt_friendly_datetime(risk.connection_departure_iso, 'hi')}",
                "",
                "देरी की वजह",
            ]
        )

        why_bullets: list[str] = []
        if pred.origin_spillover_min >= 15 and pred.incoming_train_number:
            why_bullets.append(
                f"आज के आने वाले डिब्बे (ट्रेन {pred.incoming_train_number}) देरी से चल रहे हैं, "
                f"जिससे {board_city} से प्रस्थान में ~{_fmt_duration(pred.origin_spillover_min, 'hi')} की देरी जुड़ सकती है।"
            )
        min_vis = int(round(pred.min_route_visibility_m))
        if min_vis <= 250:
            why_bullets.append(f"रूट पर घने कोहरे की आशंका है (दृश्यता ~{min_vis} मीटर तक गिर सकती है)।")
        elif min_vis <= 800:
            why_bullets.append(f"रूट के कुछ हिस्सों में हल्का से मध्यम कोहरा है (न्यूनतम दृश्यता ~{min_vis} मीटर)।")
        else:
            why_bullets.append(f"दृश्यता फिलहाल सामान्य (~{min_vis} मीटर) है, सर्दियों के नियमित रेल ट्रैफिक को ध्यान में रखा गया है।")

        if pred.corridor_avg_delay_min >= 45:
            why_bullets.append(
                f"इस रूट पर अन्य ट्रेनें अभी औसतन ~{_fmt_duration(int(round(pred.corridor_avg_delay_min)), 'hi')} देरी से चल रही हैं।"
            )

        for bullet in why_bullets:
            lines.append(f"  • {bullet}")

        lines.append("")
        lines.append("इसके बजाय क्या विकल्प लें")
        if report.alternatives:
            for i, alt in enumerate(report.alternatives[:3], start=1):
                lines.append(f"  {i}. {alt.title}")
                parts: list[str] = []
                if alt.departure_iso and alt.arrival_iso:
                    parts.append(
                        f"प्रस्थान {_fmt_clock(alt.departure_iso, 'hi')} -> आगमन {_fmt_clock(alt.arrival_iso, 'hi')}"
                    )
                if alt.new_miss_probability_pct is not None:
                    parts.append(
                        "सुरक्षित विकल्प"
                        if alt.new_risk_level == "SAFE"
                        else f"छूटने का जोखिम ~{alt.new_miss_probability_pct}%"
                    )
                if parts:
                    lines.append(f"     {' · '.join(parts)}")
                else:
                    lines.append(f"     {alt.reason}")
        else:
            lines.append("  फिलहाल बदलाव की आवश्यकता नहीं है — आपकी वर्तमान यात्रा सुरक्षित दिख रही है।")

        lines.extend(
            [
                "",
                "प्रस्थान से पहले हम आपकी ट्रेन की स्थिति अपने आप दोबारा जांचेंगे।",
                "",
                "शुभ एवं सुरक्षित सर्दियों की यात्रा,",
                "कोहरा (Kohra)",
            ]
        )
        return subject, "\n".join(lines)

    board_city = names.get(pred.boarding_station, pred.boarding_station)
    alight_city = names.get(pred.alighting_station, pred.alighting_station)
    conn_clock = _fmt_clock(risk.connection_departure_iso)
    delay_text = _fmt_duration(pred.total_p50_min)
    upper_delay_text = _fmt_duration(pred.total_p85_min)

    if risk.risk_level == "CRITICAL":
        subject = f"Kohra Alert: High chance of missing your {conn_clock} connection (Train {pred.train_number})"
        intro_risk = f"puts your {conn_clock} onward connection at high risk ({risk.miss_probability_pct}% chance of missing)."
        leave_advice = (
            "Don't head to the station yet — consider switching to one of the\n"
            "  safer options below before leaving home."
        )
    elif risk.risk_level == "AT_RISK":
        subject = f"Kohra Update: Tight {conn_clock} connection on Train {pred.train_number}"
        intro_risk = f"makes your {conn_clock} onward connection tight ({risk.miss_probability_pct}% miss risk)."
        leave_advice = (
            "Check once more before booking your cab and keep one of the\n"
            "  backup options below ready in case fog thickens overnight."
        )
    else:
        subject = f"Kohra Update: Your Train {pred.train_number} connection looks safe"
        intro_risk = f"leaves a comfortable margin for your {conn_clock} onward connection."
        leave_advice = "All clear — you can head to the station as planned."

    subject = subject[:100]

    delay_phrase = (
        f"expected to run about {delay_text} late in winter fog"
        if pred.total_p50_min >= 10
        else "currently expected to run mostly on time"
    )

    lines = [
        "Kohra (कोहरा) · Before You Leave Home Update",
        "--------------------------------------------------",
        "",
        "Hi there,",
        "",
        f"Your train {pred.train_number} {pred.train_name} ({board_city} -> {alight_city}) is",
        f"{delay_phrase}, which {intro_risk}",
        "",
        "BEFORE YOU LEAVE HOME",
        f"  {leave_advice}",
        "",
        "YOUR TRIP AT A GLANCE",
        f"  Train              : {pred.train_number} {pred.train_name}",
        f"  Route              : {board_city} -> {alight_city}",
        f"  Scheduled Arrival  : {_fmt_friendly_datetime(pred.scheduled_arrival_iso)}",
        (
            f"  Expected Arrival   : {_fmt_friendly_datetime(pred.predicted_arrival_p50_iso)} (~{delay_text} late)"
            if pred.total_p50_min >= 10
            else f"  Expected Arrival   : {_fmt_friendly_datetime(pred.predicted_arrival_p50_iso)} (On time)"
        ),
    ]

    if pred.total_p85_min > pred.total_p50_min + 15:
        lines.append(
            f"  Heavier-Fog Range  : Could reach {_fmt_clock(pred.predicted_arrival_p85_iso)} (~{upper_delay_text} late)"
        )

    lines.extend(
        [
            f"  Onward Connection  : {risk.connection_label} · {_fmt_friendly_datetime(risk.connection_departure_iso)}",
            "",
            "WHY DELAYS ARE EXPECTED",
        ]
    )

    why_bullets: list[str] = []
    if pred.origin_spillover_min >= 15 and pred.incoming_train_number:
        why_bullets.append(
            f"Today's incoming coaches (Train {pred.incoming_train_number}) are running late, "
            f"adding ~{_fmt_duration(pred.origin_spillover_min)} departure carryover at {board_city}."
        )
    min_vis = int(round(pred.min_route_visibility_m))
    if min_vis <= 250:
        why_bullets.append(f"Dense winter fog expected along the route (visibility dipping near ~{min_vis}m).")
    elif min_vis <= 800:
        why_bullets.append(f"Moderate winter mist along parts of the route (lowest visibility ~{min_vis}m).")
    else:
        why_bullets.append(f"Visibility looks manageable (~{min_vis}m), with normal winter rail congestion factored in.")

    if pred.corridor_avg_delay_min >= 45:
        why_bullets.append(
            f"Other trains on this corridor are averaging ~{_fmt_duration(int(round(pred.corridor_avg_delay_min)))} late right now."
        )

    for bullet in why_bullets:
        lines.append(f"  • {bullet}")

    lines.append("")
    lines.append("WHAT TO TAKE INSTEAD")
    if report.alternatives:
        for i, alt in enumerate(report.alternatives[:3], start=1):
            lines.append(f"  {i}. {alt.title}")
            parts: list[str] = []
            if alt.departure_iso and alt.arrival_iso:
                parts.append(f"Departs {_fmt_clock(alt.departure_iso)} -> Arrives {_fmt_clock(alt.arrival_iso)}")
            if alt.new_miss_probability_pct is not None:
                parts.append(
                    "Safe choice"
                    if alt.new_risk_level == "SAFE"
                    else f"Miss risk ~{alt.new_miss_probability_pct}%"
                )
            if parts:
                lines.append(f"     {' · '.join(parts)}")
            else:
                lines.append(f"     {alt.reason}")
    else:
        lines.append("  No changes needed right now — your current journey looks comfortable.")

    lines.extend(
        [
            "",
            "We will check your train again automatically before departure.",
            "",
            "Safe winter travels,",
            "Kohra (कोहरा)",
        ]
    )
    return subject, "\n".join(lines)


class AlertAndScheduleManager:
    """Wraps Amazon EventBridge Scheduler (T-12h/T-6h/T-3h) and Amazon SNS email alerts."""

    def __init__(
        self,
        region: str = "ap-south-1",
        topic_arn: str = "",
        watcher_function_arn: str = "",
        scheduler_role_arn: str = "",
        schedule_group_name: str = "default",
        sns_client: Any | None = None,
        scheduler_client: Any | None = None,
        dry_run: bool = False,
    ) -> None:
        self.region = region
        self.topic_arn = topic_arn or os.getenv("ALERTS_TOPIC_ARN", "")
        self.watcher_function_arn = watcher_function_arn or os.getenv("WATCHER_FUNCTION_ARN", "")
        self.scheduler_role_arn = scheduler_role_arn or os.getenv("SCHEDULER_ROLE_ARN", "")
        self.schedule_group_name = schedule_group_name
        self.dry_run = dry_run
        self._sns = sns_client
        self._scheduler = scheduler_client

    def _get_sns(self) -> Any:
        if self._sns is None:
            import boto3

            self._sns = boto3.client("sns", region_name=self.region)
        return self._sns

    def _get_scheduler(self) -> Any:
        if self._scheduler is None:
            import boto3

            self._scheduler = boto3.client("scheduler", region_name=self.region)
        return self._scheduler

    def ensure_email_subscription(self, email: str) -> dict[str, Any]:
        """Subscribe user email to KohraAlertsTopic with per-recipient SNS FilterPolicy."""
        clean_email = email.strip().lower()
        if self.dry_run or not self.topic_arn:
            return {
                "subscribed": False,
                "status": "DRY_RUN",
                "note": "Local mode — SNS email subscription skipped.",
            }

        sns = self._get_sns()
        # Check if this email already has a subscription on the topic
        existing = sns.list_subscriptions_by_topic(TopicArn=self.topic_arn).get(
            "Subscriptions", []
        )
        for sub in existing:
            if (
                sub.get("Protocol") == "email"
                and str(sub.get("Endpoint", "")).strip().lower() == clean_email
            ):
                arn = sub.get("SubscriptionArn", "")
                if arn and arn != "PendingConfirmation":
                    return {
                        "subscribed": True,
                        "status": "CONFIRMED",
                        "note": "Email alerts active for this address.",
                    }
                return {
                    "subscribed": True,
                    "status": "PENDING_CONFIRMATION",
                    "note": (
                        "Check your inbox and click 'Confirm subscription' from "
                        "AWS Notifications to activate email alerts."
                    ),
                }

        sns.subscribe(
            TopicArn=self.topic_arn,
            Protocol="email",
            Endpoint=clean_email,
            Attributes={"FilterPolicy": json.dumps({"recipient_email": [clean_email]})},
        )
        return {
            "subscribed": True,
            "status": "PENDING_CONFIRMATION",
            "note": (
                "Confirmation email sent by AWS SNS. Click 'Confirm subscription' in your "
                "inbox to receive before-you-leave alerts."
            ),
        }

    def schedule_pre_departure_checks(
        self,
        journey_id: str,
        scheduled_departure_iso: str,
    ) -> list[dict[str, str]]:
        """Create EventBridge Scheduler one-shot checks at T-12h, T-6h, and T-3h IST."""
        checks = compute_pre_departure_check_times(scheduled_departure_iso)
        created: list[dict[str, str]] = []

        for label, at_iso in checks:
            schedule_name = f"kohra-{journey_id}-{label.lower().replace('-', '')}"[:64]
            if self.dry_run or not self.watcher_function_arn or not self.scheduler_role_arn:
                created.append(
                    {
                        "label": label,
                        "schedule_name": schedule_name,
                        "run_at_ist": at_iso,
                        "status": "DRY_RUN",
                    }
                )
                continue

            scheduler = self._get_scheduler()
            scheduler.create_schedule(
                Name=schedule_name,
                GroupName=self.schedule_group_name,
                ScheduleExpression=f"at({at_iso})",
                ScheduleExpressionTimezone="Asia/Kolkata",
                FlexibleTimeWindow={"Mode": "OFF"},
                ActionAfterCompletion="DELETE",
                Target={
                    "Arn": self.watcher_function_arn,
                    "RoleArn": self.scheduler_role_arn,
                    "Input": json.dumps(
                        {
                            "source": "kohra.scheduler",
                            "journey_id": journey_id,
                            "check_label": label,
                        }
                    ),
                },
            )
            created.append(
                {
                    "label": label,
                    "schedule_name": schedule_name,
                    "run_at_ist": at_iso,
                    "status": "SCHEDULED",
                }
            )
        return created

    def delete_schedules(self, schedule_names: list[str]) -> None:
        if self.dry_run or not schedule_names:
            return
        scheduler = self._get_scheduler()
        for name in schedule_names:
            try:
                scheduler.delete_schedule(Name=name, GroupName=self.schedule_group_name)
            except Exception:
                # Schedule may have already fired and auto-deleted
                continue

    def publish_email_alert(
        self,
        email: str,
        journey_id: str,
        report: JourneyAnalysisReport,
        check_label: str = "Pre-Departure Check",
        station_names: dict[str, str] | None = None,
        language: str = "en",
    ) -> dict[str, Any]:
        """Publish a targeted email alert via Amazon SNS (routed via recipient_email FilterPolicy)."""
        clean_email = email.strip().lower()
        subject, body = format_sns_alert_email(
            journey_id,
            report,
            check_label=check_label,
            station_names=station_names,
            language=language,
        )

        if self.dry_run or not self.topic_arn:
            return {
                "sent": False,
                "status": "DRY_RUN",
                "subject": subject,
                "preview": body[:240],
            }

        sns = self._get_sns()
        resp = sns.publish(
            TopicArn=self.topic_arn,
            Subject=subject,
            Message=body,
            MessageAttributes={
                "recipient_email": {
                    "DataType": "String",
                    "StringValue": clean_email,
                }
            },
        )
        return {
            "sent": True,
            "status": "PUBLISHED",
            "message_id": resp.get("MessageId", ""),
            "subject": subject,
        }
