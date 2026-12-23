"""Calendar providers. Each one exposes fetch(settings, start, end)."""
from . import google, icloud

PROVIDERS = {"google": google.fetch, "icloud": icloud.fetch}
