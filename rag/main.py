from pathlib import Path
import sys

SERVICE_ROOT = Path(__file__).resolve().parent
SRC_DIR = SERVICE_ROOT / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.app import create_app  # pylint: disable=import-error,wrong-import-position

app = create_app()
