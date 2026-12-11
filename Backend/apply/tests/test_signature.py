from PIL import Image, ImageDraw, ImageFont
import os

if __name__ == "__main__":
    # Create a simple signature image
    img = Image.new('RGB', (400, 150), color='white')
    draw = ImageDraw.Draw(img)

    # Draw signature text
    try:
        # Try to use a cursive font if available
        font = ImageFont.truetype("arial.ttf", 40)
    except:
        font = ImageFont.load_default()

    draw.text((50, 50), "Jane Student", fill='black', font=font)

    # Add a line underneath
    draw.line([(40, 120), (360, 120)], fill='black', width=2)

    # Save to Desktop
    current_dir = os.path.dirname(os.path.abspath(__file__))
    backend_dir = os.path.dirname(os.path.dirname(current_dir))
    signature_path = os.path.join(backend_dir, 'test_signature.png')
    img.save(signature_path)

    print(f"✓ Signature saved to: {signature_path}")
    print(f"\nUse this curl command:")
    print(f'curl -X POST http://127.0.0.1:8000/apply/contracts/1/finalize/ \\')
    print(f'  -H "Authorization: Bearer YOUR_TOKEN" \\')
    print(f'  -F "signature_image=@{signature_path}"')
