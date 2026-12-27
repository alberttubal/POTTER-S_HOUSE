from datetime import timedelta

from django.test import TestCase
from django.utils import timezone

from .models import IdempotencyKey
from .tasks import cleanup_idempotency_keys


class IdempotencyCleanupTaskTests(TestCase):
    def test_cleanup_deletes_expired_keys_and_preserves_active_keys(self):
        now = timezone.now()
        expired = IdempotencyKey.objects.create(
            key="expired-key",
            request_hash="expired-hash",
            expires_at=now - timedelta(seconds=1),
        )
        active = IdempotencyKey.objects.create(
            key="active-key",
            request_hash="active-hash",
            expires_at=now + timedelta(hours=1),
        )

        cleanup_idempotency_keys()

        self.assertFalse(IdempotencyKey.objects.filter(pk=expired.pk).exists())
        self.assertTrue(IdempotencyKey.objects.filter(pk=active.pk).exists())
