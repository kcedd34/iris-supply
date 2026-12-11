"""A CA bundle without expired certificates.

The system bundle can hold a root that expired recently. IRIS logs every expired certificate it loads as an error,
which is noise for a client that only needs to reach one weather service.
"""
from __future__ import annotations

import re
import subprocess

PEM = re.compile(r"-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----", re.S)


def split(bundle: str) -> list[str]:
    return PEM.findall(bundle)


def still_valid(certificate: str) -> bool:
    """True when `openssl` says the certificate does not expire within the next second."""
    result = subprocess.run(["openssl", "x509", "-noout", "-checkend", "0"], input=certificate.encode(),
                            capture_output=True, check=False)
    return result.returncode == 0


def clean(source: str, target: str) -> int:
    """Writes the valid certificates of ``source`` to ``target``. Returns how many were kept."""
    with open(source, encoding="utf-8") as handle:
        certs = split(handle.read())
    kept = [c for c in certs if still_valid(c)]
    with open(target, "w", encoding="utf-8") as handle:
        handle.write("\n".join(kept) + "\n")
    return len(kept)
