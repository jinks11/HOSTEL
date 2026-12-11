from base64 import b64encode
from django.core.exceptions import ValidationError
from django.utils import timezone
from django.template.defaultfilters import linebreaksbr
from django.utils.html import escape
from django.core.files.base import ContentFile
from PIL import Image
import io
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from .models import Contract

def signature_source(field, embed):
    if not field:
        return ''
    if not embed:
        return field.url
    try:
        with field.storage.open(field.name, 'rb') as source:
            image_data = source.read()
        with Image.open(io.BytesIO(image_data)) as image:
            if image.format not in ('PNG', 'JPEG'):
                raise ValidationError("Use a PNG or JPEG signature.")
            mime_type = Image.MIME[image.format]
            image.verify()
    except OSError as exc:
        raise ValidationError("A signature image could not be loaded. Upload it again before signing.") from exc
    return f"data:{mime_type};base64,{b64encode(image_data).decode('ascii')}"


def render_contract_html(contract, show_landlord_signature=True, show_applicant_signature=True, *, embed_signatures=False):
    """
    Render contract HTML for MVP - no room assignment shown.
    Room placement handled manually by caretaker.
    """
    applicant = contract.application.applicant
    block = contract.application.block
    landlord = block.landlord if block else None
    
    landlord_signature_url = ""
    applicant_signature_url = ""
    
    if landlord and show_landlord_signature:
        landlord_signature_url = signature_source(landlord.landlord_signature, embed_signatures)
    if show_applicant_signature:
        applicant_signature_url = signature_source(contract.signature_image, embed_signatures)
    
    # Calculate rent amount from bedspace price and stay duration
    rent_amount = contract.checkout_amount if block else 0
    title = escape(contract.template_title)
    
    html = f"""
    <html>
    <head><title>{title}</title></head>
    <body>
        <h1>{title}</h1>
        
        <h2>Hostel Information</h2>
        <p><strong>Hostel Name:</strong> {escape(block.name) if block else 'N/A'}</p>
        <p><strong>Location:</strong> {escape(block.location) if block else 'N/A'}</p>
        <p><strong>Bedspace Price (per month):</strong> K{block.bedspace_price if block else 0}</p>
        <p><strong>Total Rent Amount:</strong> K{rent_amount:.2f}</p>
        <p><em>Note: Room assignment will be provided by the caretaker upon arrival.</em></p>
        
        <h2>Tenant Information</h2>
        <p><strong>Name:</strong> {escape(applicant.name)}</p>
        <p><strong>Email:</strong> {escape(applicant.email)}</p>
        <p><strong>Phone:</strong> {escape(applicant.phone or 'N/A')}</p>
        <p><strong>NRC Number:</strong> {escape(applicant.nrc_number or 'N/A')}</p>
        <p><strong>University:</strong> {escape(applicant.university or 'N/A')}</p>
        <p><strong>Program:</strong> {escape(applicant.study_program or 'N/A')}</p>
        
        <h2>Contract Period</h2>
        <p><strong>Start Date:</strong> {contract.start_date.strftime("%B %d, %Y") if contract.start_date else 'TBD'}</p>
        <p><strong>End Date:</strong> {contract.end_date.strftime("%B %d, %Y") if contract.end_date else 'TBD'}</p>
        <p><strong>Duration:</strong> {contract.stay_duration_months or 'N/A'} month(s)</p>
        
        <h2>Caretaker Contact</h2>
        <p><strong>Name:</strong> {escape(block.caretaker_name or 'N/A')}</p>
        <p><strong>Phone:</strong> {escape(block.caretaker_phone or 'N/A')}</p>
        
        <h2>Terms and Conditions</h2>
        <p>{linebreaksbr(block.hostel_terms or 'No specific terms provided.')}</p>
        
        <h2>Rules</h2>
        <p>{linebreaksbr(block.rules or 'No specific rules provided.')}</p>
        
        <h2>Signatures</h2>
        <div>
            <p><strong>Landlord:</strong></p>
            {'<img src="' + escape(landlord_signature_url) + '" height="80" />' if landlord_signature_url else '<p>Pending</p>'}
        </div>
        <div>
            <p><strong>Tenant:</strong></p>
            {'<img src="' + escape(applicant_signature_url) + '" height="80" />' if applicant_signature_url else '<p>Pending</p>'}
        </div>
        
        <p><em>Contract generated on {timezone.now().strftime("%Y-%m-%d %H:%M")}</em></p>
    </body>
    </html>
    """
    return html


def html_to_pdf_and_attach(contract) -> 'Contract':
    """Generate a signed PDF from the server-rendered contract."""
    from xhtml2pdf import pisa

    html_string = render_contract_html(contract, embed_signatures=True)

    # Create a file-like buffer to receive PDF data
    result = io.BytesIO()
    
    pdf = pisa.pisaDocument(io.BytesIO(html_string.encode("UTF-8")), result)

    if pdf.err:
        raise Exception(f"Error generating PDF: {pdf.err}")
    
    # Get PDF bytes
    pdf_bytes = result.getvalue()
    
    # Create filename
    filename = f"contract_{contract.id}_signed.pdf"
    
    # Save to contract.signed_document field
    contract.signed_document.save(
        filename,
        ContentFile(pdf_bytes),
        save=True
    )
    
    return contract