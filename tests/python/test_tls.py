import subprocess

import pytest

from rushdesk import tls


def make_cert(days):
    """A throw-away self-signed certificate valid for `days` (negative: already expired)."""
    from datetime import datetime, timedelta, timezone
    try:
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        from cryptography.x509.oid import NameOID
    except ImportError:
        pytest.skip("cryptography is not installed")
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "t")])
    now = datetime.now(timezone.utc)
    start, end = (now - timedelta(days=30), now + timedelta(days=days)) if days > 0 else (now - timedelta(days=60), now + timedelta(days=days))
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(1).not_valid_before(start).not_valid_after(end).sign(key, hashes.SHA256()))
    return cert.public_bytes(serialization.Encoding.PEM).decode()


def test_split_finds_every_block():
    text = "junk\n-----BEGIN CERTIFICATE-----\nAAA\n-----END CERTIFICATE-----\nmore\n-----BEGIN CERTIFICATE-----\nBBB\n-----END CERTIFICATE-----\n"
    assert len(tls.split(text)) == 2


def test_expired_certificates_are_dropped(tmp_path):
    good, bad = make_cert(30), make_cert(-5)
    source, target = tmp_path / "in.pem", tmp_path / "out.pem"
    source.write_text(good + bad)
    assert tls.clean(str(source), str(target)) == 1
    assert target.read_text().strip() == good.strip()


def test_openssl_is_available():
    assert subprocess.run(["openssl", "version"], capture_output=True).returncode == 0
