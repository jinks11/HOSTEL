"""Local, isolated settings for automated tests and coverage."""
import os
import tempfile

os.environ.setdefault('DJANGO_DEBUG', 'true')
from .settings import *

ALLOWED_HOSTS = ['testserver', 'localhost', '127.0.0.1']
SECURE_SSL_REDIRECT = False

DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': ':memory:'}}
_media_directory = tempfile.TemporaryDirectory(prefix='hms-test-media-')
MEDIA_ROOT = _media_directory.name
EMAIL_BACKEND = 'django.core.mail.backends.locmem.EmailBackend'
PAYMENT_GATEWAY_API_KEY = PAYMENT_GATEWAY_SECRET = PAYMENT_WEBHOOK_SECRET = ''
EXPO_PUSH_ENABLED = False
PAYMENT_SIMULATION_ENABLED = True

PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher', *PASSWORD_HASHERS]

# The suite repeatedly signs in from the same test client address.
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    'DEFAULT_THROTTLE_RATES': dict.fromkeys(REST_FRAMEWORK['DEFAULT_THROTTLE_RATES'], '10000/min'),
}
