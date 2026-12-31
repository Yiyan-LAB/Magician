# -*- coding: utf-8 -*-
"""做安裝檔要帶的那一份成品：只放某一天以後的行情。

借用 core 的 產檔.py：把來源每個商品的 1 分 K 只留「交易日 >= 起日」的列，暫時寫到 build\\來源\\，
再用它產出 build\\Magician.html（不動 core\\Magician.html 那一份）。來源只讀不改；暫時的來源產完就刪。
用法：python -B -X utf8 打包用產檔.py [起日，預設 2026-06-12]
"""
import importlib.util, pathlib, shutil, sys

HERE = pathlib.Path(__file__).resolve().parent
START = sys.argv[1] if len(sys.argv) > 1 else "2026-06-12"
spec = importlib.util.spec_from_file_location("gen", HERE.parent / "core" / "產檔.py")
gen = importlib.util.module_from_spec(spec); spec.loader.exec_module(gen)

sys.argv = sys.argv[:1]
src = gen.source_dir()
tmp, out = HERE / "build" / "來源", HERE / "build" / "Magician.html"
if tmp.exists():
    shutil.rmtree(tmp)
tmp.mkdir(parents=True)
try:
    for P in gen.PRODUCTS:
        if not P.get("bars", True):
            continue
        f = src / f"{P['code']}.csv"
        if not f.is_file():
            sys.exit(f"找不到 {f}（這支只認完整格式的 <代號>.csv）")
        kept = 0
        with open(f, encoding="utf-8", newline="") as r, open(tmp / f.name, "w", encoding="utf-8", newline="") as w:
            head = r.readline()
            if not head.startswith("trading_date,"):
                sys.exit(f"{f.name} 第一欄不是 trading_date，這支只認完整格式")
            w.write(head)
            for line in r:
                if line[:10] >= START:
                    w.write(line); kept += 1
        print(f"{P['code']}：留 {kept:,} 列（交易日 {START} 起）")
    sys.argv = [sys.argv[0], str(tmp)]
    gen.OUTPUT = out
    gen.main()
finally:
    shutil.rmtree(tmp, ignore_errors=True)
