from pathlib import Path
import sys

from codeindex_rag.app import create_app

SERVICE_ROOT = Path(__file__).resolve().parent
SRC_DIR = SERVICE_ROOT / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

app = create_app()
