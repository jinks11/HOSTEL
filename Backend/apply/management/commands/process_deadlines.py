from time import sleep

from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections
from django.utils import timezone

from apply.services.deadlines import process_deadlines
from apply.services.push import deliver_push_updates


class Command(BaseCommand):
    help = 'Expire overdue offers and unpaid contracts and send in-app deadline reminders.'

    def add_arguments(self, parser):
        parser.add_argument('--watch', action='store_true', help='Keep processing deadlines at the configured interval.')
        parser.add_argument('--interval', type=int, default=300, help='Seconds between runs in watch mode (default: 300).')

    def handle(self, *args, **options):
        interval = options['interval']
        if interval <= 0:
            raise CommandError('The interval must be greater than zero.')
        try:
            while True:
                close_old_connections()
                try:
                    counts = process_deadlines(timezone.now())
                    deliver_push_updates()
                finally:
                    close_old_connections()
                if not options['watch'] or any(counts.values()):
                    self.stdout.write(
                        f"Offers expired: {counts['offers_expired']}, "
                        f"contracts expired: {counts['contracts_expired']}, "
                        f"reminders: {counts['reminders']}"
                    )
                if not options['watch']:
                    return
                sleep(interval)
        except KeyboardInterrupt:
            if not options['watch']:
                raise
