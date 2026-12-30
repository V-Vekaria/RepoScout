from pathlib import Path
p = Path(__file__).resolve().parent
(p / 'index.html').write_text((p / 'template.html').read_text().replace('/*CORE*/', (p / 'core.js').read_text()))
