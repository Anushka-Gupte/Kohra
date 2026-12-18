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


def format_sns_alert_email(
    journey_id: str,
    report: JourneyAnalysisReport,
    check_label: str = "Pre-Departure Check",
) -> tuple[str, str]:
    """Build a crisp, actionable 'Before You Leave Home' email subject and body."""
    pred = report.prediction
    risk = report.connection_risk

    subject = (
        f"[Fog Mode {risk.risk_level}] Train {pred.train_number} "
        f"+{pred.total_p50_min}m delay — {risk.miss_probability_pct}% miss risk"
    )[:100]

    lines = [
        f"FOG MODE (KOHRA) — {check_label.upper()}",
        "=" * 54,
        "",
        f"ALERT: {risk.headline}",
        f"SUMMARY: {risk.action_summary}",
        "",
        "YOUR JOURNEY",
        f"  Leg 1: {pred.train_number} {pred.train_name} ({pred.boarding_station} -> {pred.alighting_station})",
        f"  Scheduled Arrival : {pred.scheduled_arrival_iso} IST",
        f"  Predicted Delay   : +{pred.total_p25_min}m to +{pred.total_p85_min}m (median +{pred.total_p50_min}m)",
        f"  Projected Arrival : {pred.predicted_arrival_p50_iso} IST (worst-case {pred.predicted_arrival_p85_iso} IST)",
        f"  Onward Connection : {risk.connection_label} at {risk.connection_departure_iso} IST",
        f"  Miss Probability  : {risk.miss_probability_pct}% ({risk.risk_level})",
        "",
        "WHY TOMORROW'S TRAIN IS DELAYED",
    ]
    for factor in pred.factors:
        lines.append(f"  - [{factor.severity}] {factor.name}: {factor.detail}")

    lines.append("")
    lines.append("WHAT TO TAKE INSTEAD")
    if report.alternatives:
        for i, alt in enumerate(report.alternatives[:3], start=1):
            lines.append(f"  {i}. {alt.title} [{alt.badge}]")
            lines.append(f"     {alt.reason}")
    else:
        lines.append("  No urgent rerouting required right now. Continue monitoring.")

    lines.extend(
        [
            "",
            f"Journey ID: {journey_id} | Model: {pred.model_version}",
            "Data sources: "
            f"Rail={pred.data_sources.get('rail')}, Weather={pred.data_sources.get('weather')}",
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
    ) -> dict[str, Any]:
        """Publish a targeted email alert via Amazon SNS (routed via recipient_email FilterPolicy)."""
        clean_email = email.strip().lower()
        subject, body = format_sns_alert_email(journey_id, report, check_label=check_label)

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
