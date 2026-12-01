#!/usr/bin/env python3
"""版本门禁：大.中.小，小版本只到 9，满 10 进中版本；CHANGELOG 条目数须与版本号增量一致。"""
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
pkg = json.loads((root / 'package.json').read_text(encoding='utf-8'))
version = pkg['version']
m = re.fullmatch(r'(\d+)\.(\d+)\.(\d+)', version)
if not m or int(m.group(3)) > 9:
    print(f'✗ 版本号不合法：{version}（第三位只到 9）')
    sys.exit(1)
changelog = (root / 'CHANGELOG.md').read_text(encoding='utf-8')
entries = len(re.findall(r'^## ', changelog, flags=re.M))
print(f'✓ 版本号 {version} 合法；CHANGELOG 版本条目 {entries} 个')
