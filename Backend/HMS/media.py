from pathlib import PurePosixPath

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.storage import default_storage
from django.db.models import Q
from django.http import FileResponse, Http404
from django.views.decorators.http import require_safe
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apply.models import Contract
from onboard.models import HostelBlock
from reports.models import DamageReport


PUBLIC_IMAGE_TYPES = {
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
}


@require_safe
def public_image(request, folder, filename):
    content_type = PUBLIC_IMAGE_TYPES.get(PurePosixPath(filename).suffix.lower())
    if not content_type or '\\' in filename:
        raise Http404

    try:
        upload = default_storage.open(f'{folder}/{filename}', 'rb')
    except FileNotFoundError as exc:
        raise Http404 from exc

    response = FileResponse(upload, content_type=content_type)
    response['X-Content-Type-Options'] = 'nosniff'
    return response


class PrivateUploadView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, path):
        relative = PurePosixPath(path)
        if '\\' in path or '..' in relative.parts or relative.as_posix() != path:
            raise Http404

        folder = relative.parts[0]
        user = request.user
        if folder == 'student_IDs':
            allowed = user.studentid.name == path
        elif folder == 'ownership_docs':
            hostels = HostelBlock.objects.filter(proof_of_ownership=path)
            if not user.is_staff:
                hostels = hostels.filter(landlord=user)
            allowed = hostels.exists()
        elif folder == 'landlord_signatures':
            owners = get_user_model().objects.filter(landlord_signature=path)
            allowed = owners.filter(pk=user.pk).exists() or Contract.objects.filter(
                application__applicant=user, application__block__landlord__in=owners,
            ).exists()
        elif folder == 'reports':
            url = f'{settings.MEDIA_URL}{path}'
            reports = DamageReport.objects.filter(is_deleted=False, images__icontains=url).filter(
                Q(tenantID=user) | Q(landlordID=user) | Q(hostel__caretaker=user),
            )
            allowed = any(url in images for images in reports.values_list('images', flat=True))
        else:
            contracts = Contract.objects.filter(
                Q(application__applicant=user) | Q(application__block__landlord=user),
            )
            if user.is_superuser:
                contracts = Contract.objects.all()
            field = 'signed_document' if folder == 'contracts' else 'signature_image'
            allowed = contracts.filter(**{field: path}).exists()

        if not allowed:
            raise Http404
        try:
            upload = default_storage.open(path, 'rb')
        except FileNotFoundError as exc:
            raise Http404 from exc
        response = FileResponse(upload, as_attachment=folder in {'contracts', 'ownership_docs'})
        response['Cache-Control'] = 'private, no-store'
        response['X-Content-Type-Options'] = 'nosniff'
        response['Content-Security-Policy'] = 'sandbox'
        return response
