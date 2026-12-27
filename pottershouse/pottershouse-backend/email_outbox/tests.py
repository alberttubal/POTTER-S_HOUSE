from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone

from .models import EmailOutbox
from .tasks import _send_message


class EmailOutboxTaskTests(TestCase):
    def _message(self, **overrides):
        values = {
            "to_email": "customer@example.com",
            "subject": "Booking received",
            "template": "booking_received",
            "payload": {"customer_name": "Test User"},
        }
        values.update(overrides)
        return EmailOutbox.objects.create(**values)

    @patch("email_outbox.tasks._render_body", return_value="Rendered email body")
    @patch("email_outbox.tasks.send_mail")
    def test_queued_message_transitions_to_sent(self, send_mail, _render_body):
        message = self._message()

        result = _send_message(message)

        message.refresh_from_db()
        self.assertTrue(result)
        self.assertEqual(message.status, "sent")
        self.assertIsNotNone(message.sent_at)
        send_mail.assert_called_once()

    @patch("email_outbox.tasks.send_pagerduty_event")
    @patch("email_outbox.tasks._render_body", return_value="Rendered email body")
    @patch("email_outbox.tasks.send_mail", side_effect=RuntimeError("SMTP unavailable"))
    def test_failure_increments_attempts_and_triggers_manual_review(self, send_mail, _render_body, pagerduty):
        message = self._message(
            status="failed",
            attempts=3,
            last_attempt_at=timezone.now() - timedelta(minutes=10),
        )

        result = _send_message(message)

        message.refresh_from_db()
        self.assertFalse(result)
        self.assertEqual(message.status, "failed")
        self.assertEqual(message.attempts, 4)
        self.assertTrue(message.manual_review)
        pagerduty.assert_called_once()

    def test_should_retry_uses_exponential_backoff(self):
        last_attempt = timezone.now()
        message = self._message(
            status="failed",
            attempts=2,
            last_attempt_at=last_attempt,
        )

        with patch(
            "email_outbox.models.timezone.now",
            return_value=last_attempt + timedelta(seconds=59),
        ):
            self.assertFalse(message.should_retry())

        with patch(
            "email_outbox.models.timezone.now",
            return_value=last_attempt + timedelta(seconds=60),
        ):
            self.assertTrue(message.should_retry())
