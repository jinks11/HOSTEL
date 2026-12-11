import requests
import hashlib
import hmac
import logging
from django.conf import settings
from django.core import signing
from urllib.parse import quote, urlencode, urlsplit

logger = logging.getLogger(__name__)

class PaymentGatewayService:
    """
    Abstract payment gateway service.
    Replace with actual gateway implementation (Zynle, Tumeny, MTN MoMo, Airtel Money...etc)
    """

    def __init__(self):
        self.api_key = getattr(settings, 'PAYMENT_GATEWAY_API_KEY', '')
        self.api_secret = getattr(settings, 'PAYMENT_GATEWAY_SECRET', '')
        self.base_url = getattr(settings, 'PAYMENT_GATEWAY_URL', '').rstrip('/')
        self.webhook_secret = getattr(settings, 'PAYMENT_WEBHOOK_SECRET', '')
        gateway_url = urlsplit(self.base_url)
        self.configured = bool(
            self.api_key and self.api_secret
            and gateway_url.scheme == 'https'
            and gateway_url.hostname not in (None, 'api.paymentgateway.com', 'paymentgateway.com')
            and not gateway_url.username and not gateway_url.password
        )

    simulation_salt = 'hms.payment.simulation'
    simulation_lifetime = 30 * 60

    def simulation_url(self, payment):
        token = signing.dumps([payment.reference, payment.payer_id], salt=self.simulation_salt)
        query = urlencode({'checkout': token})
        return f"{settings.BASE_URL.rstrip('/')}/api/payments/simulate/{payment.reference}/?{query}"

    def permits_simulation(self, payment, token):
        if not token:
            return False
        try:
            payload = signing.loads(token, salt=self.simulation_salt, max_age=self.simulation_lifetime)
        except signing.BadSignature:
            return False
        return payload == [payment.reference, payment.payer_id]

    @property
    def test_mode(self):
        return settings.DEBUG and settings.PAYMENT_SIMULATION_ENABLED and not self.configured

    def initiate_payment(self, payment):
        """
        Initiate a checkout/collection request with the external payment gateway.
        Returns a dict containing `success`, `payment_url`, `gateway_reference`, and `message`.
        In `test_mode`, returns a simulated local payment URL immediately without network calls.
        """
        # Example payload for a typical mobile money gateway
        payload = {
            'reference': payment.reference,
            'amount': str(payment.amount),
            'currency': payment.currency,
            'phone': payment.phone_number,
            'callback_url': f"{settings.BASE_URL}/api/payments/webhook/",
            'return_url': f"{settings.FRONTEND_URL}/payment/complete/{payment.reference}/",
            'description': f"Accommodation payment for {payment.hostel_block.name}",
            'metadata': {
                'contract_id': payment.contract_id,
                'payer_email': payment.payer.email,
            }
        }

        try:
            # Simulate a successful initiation in test mode
            if self.test_mode:
                return {
                    'success': True,
                    'payment_url': self.simulation_url(payment),
                    'gateway_reference': f"GW-{payment.reference}",
                    'message': 'Payment Initiated (test mode)',
                }
            
            if not self.configured:
                return {'success': False, 'message': 'Payment gateway is not configured.'}
            response = requests.post(
                f"{self.base_url}/payments/initiate",
                json=payload,
                headers={
                    'Authorization': f"Bearer {self.api_key}",
                    'Content-Type': 'application/json',
                },
                timeout=30,
                allow_redirects=False,
            )
            if response.status_code == 200:
                data = response.json()
                payment_url = data.get('payment_url') if isinstance(data, dict) else None
                redirect = urlsplit(payment_url) if isinstance(payment_url, str) else None
                if redirect is None or redirect.scheme != 'https' or not redirect.hostname or redirect.username:
                    return {'success': False, 'message': 'The gateway returned an invalid checkout URL.'}
                return {
                    'success': True,
                    'payment_url': payment_url,
                    'gateway_reference': data.get('reference'),
                    'message': 'Payment Initiated successfully',
                }
            else:
                logger.error("Payment initiation returned HTTP %s", response.status_code)
                return {
                    'success': False,
                    'message': 'Failed to initiate payment with gateway',
                }
            
        except (requests.RequestException, ValueError):
            logger.exception("Payment gateway initiation failed")
            return {
                'success': False,
                'message': 'Error connecting to payment gateway',
            }
    
    def verify_payment(self, reference):
        """
        Query the external gateway (or simulate in `test_mode`) to confirm payment status
        for a given transaction `reference`.
        """
        try:
            # Simulate verification in test mode
            if self.test_mode:
                return {
                    'success': True,
                    'status': 'processing',
                    'reference': reference,
                }
            
            if not self.configured:
                return {'success': False, 'message': 'Payment gateway is not configured.'}
            response = requests.get(
                f"{self.base_url}/payments/verify/{quote(reference, safe='')}",
                headers={
                    'Authorization': f"Bearer {self.api_key}",
                },
                timeout=30,
                allow_redirects=False,
            )

            if response.status_code == 200:
                data = response.json()
                if isinstance(data, dict):
                    return data
            else:
                return {'success': False, 'message': 'Verification failed'}
            
        except (requests.RequestException, ValueError):
            logger.exception("Payment gateway verification failed")
            return {'success': False, 'message': 'Error connecting to payment gateway'}
        
    def verify_webhook_signature(self, payload, signature):
        """
        Verify that webhook came from the payment gateway.
        Implementation depends on your gateway's signature method.
        """
        if not self.webhook_secret:
            logger.warning("Webhook secret not configured.")
            return False
        
        expected_signature = hmac.new(
            self.webhook_secret.encode(),
            payload.encode() if isinstance(payload, str) else payload,
            hashlib.sha256
        ).hexdigest()

        return signature.isascii() and hmac.compare_digest(expected_signature, signature)
    
# Singleton instance
payment_gateway = PaymentGatewayService()