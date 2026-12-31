# -*- coding: utf-8 -*-
"""產生「Magician.html」。

做的事：唯讀讀每個商品的 1 分 K，壓成小塊，放進「模板.html」，寫出「Magician.html」。
- 用 Python 內建功能就能跑。
- 全部在本機做：讀來源檔，寫出這個資料夾裡的「Magician.html」。
- 模板.html 是畫面；行情放在產出來的 Magician.html 裡。

用法：python -B 產檔.py [放 1 分 K 的資料夾]
  沒給資料夾時，照這個順序找：同一個資料夾裡的「來源路徑.txt」（第一行放路徑）→ 同一個資料夾裡的「歷史資料」資料夾。
  行情檔的檔名不是 <代號>.csv 時，可以在「來源路徑.txt」第二行寫檔名的樣子，用 {code} 代表商品代號（例如 {code}_1min.csv）。
  「歷史資料」就是這一包裡放行情的地方：把自己的 1 分 K 放進去就可以產檔（裡面的說明.md 有寫格式）。
  要用自己的 API 抓行情：另外寫一支程式把抓到的 1 分 K 存成下面的格式、放進「歷史資料」。

來源：每個商品一個檔，檔名是 <代號>.csv 或 <代號>.xlsx（Excel 只讀第一張工作表；舊的 .xls 請另存成 .xlsx 或 CSV），一列一根 1 分 K。
  兩種格式都收，看第一列的欄位名稱決定：
  （一）簡單的：只要「時間、開、高、低、收、量」六欄。欄位名稱中英文都可以（time／時間、open／開、high／高、low／低、close／收、volume／量；
        日期和時間分成兩欄也可以）。另外可以多給：合約（contract）。
        時間是那一根的開始；有寫時區（例如 +08:00）就照它，沒寫就當成那個交易所當地的時間。資料標的是結束時間的，在 PRODUCTS 那一筆加 "stamp": "end"。
        哪一根屬於哪一種盤、哪一個交易日，由程式照 EXCHANGES 裡那個交易所的開盤時間推：一個交易日的各種盤照 sessions 的先後排，
        最後一種盤收盤那天就是交易日，前面的盤（例如夜盤）算進資料裡接下來的那個交易日（所以連假前的夜盤會算到連假後）。落在各種盤時間內的 K 棒才用（其餘的會印出有幾根）。
        有給合約，圖上就會標換月；沒給就整份當成同一個合約。
  （二）完整的：自己把每一根的交易日、盤別都寫好，程式照寫的用。欄位：
        trading_date（交易日）、session（哪一種盤）、commodityid（合約）、session_start、bar_start（帶時區的時間）、
        open、high、low、close、volume。
  價格的小數位看商品：PRODUCTS 那一筆的 dec（例如原油寫 2，臺指期照預設＝整數）。資料的小數位跟設定對不上時，產檔會停下來。

時間：來源的時間帶著時區，這裡一律換成 UTC 的第幾分鐘再存；網頁要看哪個時區（交易所當地、UTC、看的人的電腦）是畫的時候才換算。
要加別的交易所：在 EXCHANGES 加一筆（當地時區、有哪幾種盤、幾點開、各開多久），在 PRODUCTS 加商品，來源檔照上面的欄位放進同一個資料夾。
行情還沒準備好的商品也可以先放進 PRODUCTS（寫 bars: False），網頁上選得到、看得到交易時間。

指標庫（可以沒有）：同一個資料夾裡的「指標庫.tsv」，跟著這包一起走的指標清單。網頁的「＋ 新增」清單會照分類列出來，點了就用 K 棒現算、畫到圖上。
  用 tab 分隔，第一列是表頭，一列一個指標：
    代號    不能重複，只能用英文、數字、底線
    名稱    網頁上顯示的名稱
    分類    網頁的清單照它分組，自己取；用 / 分層（最多 3 層）。自己加的建議放「自訂」
    畫在哪  「K線上」「副圖」或「標記」（標記是給條件用的：成立的那一根，在 K 棒下面點一個點）
    公式    寫法跟網頁上自訂指標的一樣（網頁的清單底下有寫可以用哪些字），可以用右邊那一欄的參數
    參數    可以不填。寫成 N=20 這樣，多個用逗號分開（最多 4 個）；名稱用大寫英文字母開頭、最多 4 個英數字，不能跟 O H L C V、SMA 這些撞名。
            加到圖上以後，這幾個數字可以在網頁上改
    說明    可以不填，滑鼠停在清單上會看到
  公式對不對是網頁打開時才檢查的：寫錯的那一個會在清單裡標「公式有錯」，不能加到圖上，其他的不受影響。
  在網頁上自己寫的指標先存在瀏覽器裡；按清單底下的「把自己寫的存進指標庫」會存出一份新的「指標庫.tsv」（原本的加上自己寫的），
  把它放回這個資料夾蓋掉原本的、重新產檔，它們就是指標庫的一部分了。

策略（可以沒有）：同一個資料夾裡的「策略.tsv」。跟 agent 討論出來的進出場條件寫在這裡，產檔後圖上照它標進出、
  條件裡用到的指標自動畫在圖上、點 K 棒的說明框會寫進出點位。用 tab 分隔，一列一項（前面是項目、後面是內容），沒有表頭。
  可以寫很多個策略：每一個從「名稱」那一列開始，到下一個「名稱」之前都是它的；只有一個策略時名稱可以不寫。
    名稱      這個策略叫什麼
    分類      放在畫面「策略」清單的哪一類底下（可以不寫）；用 / 分層，例如「順勢/均線」
    做多      做多的進場條件
    多單出場  多單的出場條件。有寫「做多」就一定要寫
    做空      做空的進場條件
    空單出場  空單的出場條件。有寫「做空」就一定要寫
    當沖      寫「是」＝絕不留倉：每一盤最後一根不進場，還有部位的在最後一根的開盤價出場（收盤前一根 K 棒的時刻）。可以不寫
    口數      一次進幾口。可以不寫，不寫是 1 口。一次進場就進完，不加碼
    多單分批出場、空單分批出場  先出掉一部分：寫「幾口、空一格、條件」，例如「1口 C>=ENTRY+50」。可以寫好幾列，
              每一列一次進場只用一次；口數要比「口數」少。剩下的照出場條件（或當沖）出場
  「做多」「做空」至少寫一個。條件的寫法跟網頁上自訂指標的公式一樣，另外可以用 > < >= <=、&（而且）、|（或）、NOT(x)、CROSS(a, b)，
  以及 TIME（那一根 K 棒結束的時刻，交易所當地時間，13:45 寫 1345；例如 13:15 以後不進場：條件後面加 & TIME<1315）。
  出場條件與分批出場還可以用 ENTRY（這一次的進場價）：多單賺 50 點出場寫 C>=ENTRY+50、賠 30 點出場寫 C<=ENTRY-30（空單反過來）。
  進場以後的東西：ENTRYHIGH、ENTRYLOW（進場以後每一根最高價裡最高的、最低價裡最低的）、EHHV(x)、ELLV(x)（進場以後 x 的最高、最低，x 是任何一條式子）、
  ENTRYBARS（進場以後過了幾根，進場那一根是 1）。移動停利怎麼算自己組：回落 30 點 C<=ENTRYHIGH-30、從最高的收盤回落 1% C<=EHHV(C)*0.99、
  吐回最大獲利的一半 C<=ENTRY+(ENTRYHIGH-ENTRY)*0.5…；抱滿 10 根出場寫 ENTRYBARS>=10。
  這幾個只能直接拿來加減乘除、比大小，不能放在 SMA、REF、CROSS 這類要看前幾根的算法裡；抱過換月時，價位會換算成現在這個合約的。
  條件對不對是網頁打開時才檢查的，寫錯會在畫面上面講哪裡不對。
"""
import base64
import csv
import datetime as dt
import gzip
import json
import os
import re
import struct
import zipfile
import xml.etree.ElementTree as ET
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# 交易所。每一筆：
#   name      名稱
#   tz        當地時區的名稱（例如 Asia/Taipei、America/Chicago）。網頁用瀏覽器內建的時區資料換算當地時間，日光節約時間也算在裡面
#   city      時區是哪個城市（只是給人看的）
#   sessions  這個交易所的商品一般有哪幾種盤，照一個交易日裡的先後排：
#             （來源檔 session 欄的字, 名稱, 簡稱, 當地幾點開盤, 開幾分鐘）。最多 8 種，每種不超過 1440 分鐘
#             盤中有休息的（例如午休），上午、下午要寫成兩種盤，來源檔的 session 欄也要分開，不然 K 棒會跨過休息時間
#   early     結算日提早收盤的是哪一種盤、那天開幾分鐘；沒有這回事就不寫
#   utc       （可以不寫）當地時間固定比 UTC 快幾小時。只給沒有日光節約時間的交易所寫：這台 Python 沒有時區資料時，讀簡單格式的行情用它換算
# 開幾分鐘要跟來源對得上：來源有 K 棒落在這個長度之後，產檔會停下來（剛好落在收盤那一分鐘的零星一根會併進最後一根）
# 現在還裝不下的：盤長隨季節或年份改。遇到要先擴充這支程式
EXCHANGES = {
    "TAIFEX": {"name": "臺灣期交所", "tz": "Asia/Taipei", "city": "台北", "utc": 8,
               "sessions": [("night", "夜盤", "夜", "15:00", 840), ("day", "日盤", "日", "08:45", 300)],
               "early": ("day", 285)},
    # 芝商所（CME Group）。時間照官網用美國中部時間：電子盤週日到週五 17:00 開、隔天 16:00 收，每天休息 60 分鐘
    "CME": {"name": "芝商所", "tz": "America/Chicago", "city": "芝加哥",
            "sessions": [("globex", "電子盤", "", "17:00", 1380)]},
}
# 商品。每一筆：
#   ex 交易所、code 代號、name 名稱、full 全名
#   pv        一點多少錢（當地的貨幣），網頁上成本公式的「每點」用它；不知道就寫 None
#   dec       （可以不寫）價格有幾位小數，0～6。不寫＝整數（臺指期）；原油是 2、黃金是 1
#   stamp     （可以不寫）寫 "end"＝行情檔的時間標的是那一根的結束（簡單格式才用得到）；不寫＝開始
#   bars      寫 False＝還沒有行情：只放名稱與交易時間，不讀來源檔。有行情之後把這一項拿掉
#   sessions、early   這個商品的盤跟交易所一般的不一樣時才寫，寫法同上（有寫 sessions 就整組用商品自己的，early 也要自己寫）
PRODUCTS = [
    {"ex": "TAIFEX", "code": "TXF", "name": "臺指期", "full": "臺股期貨", "pv": 200},
    {"ex": "TAIFEX", "code": "MXF", "name": "小指期", "full": "小型臺指期貨", "pv": 50},
    {"ex": "TAIFEX", "code": "TMF", "name": "微指期", "full": "微型臺指期貨", "pv": 10},
    {"ex": "CME", "code": "MCL", "name": "微型石油", "full": "微型 WTI 原油期貨", "pv": 100, "dec": 2, "bars": False},
    {"ex": "CME", "code": "MGC", "name": "微型黃金", "full": "微型黃金期貨", "pv": 10, "dec": 1, "bars": False},
]
SOURCE_NOTE = HERE / "來源路徑.txt"


def source_note():
    """「來源路徑.txt」：第一行是放 1 分 K 的資料夾；第二行（可以沒有）是檔名的樣子，{code} 代表商品代號。沒有這個檔就回 ("", "")。"""
    if not SOURCE_NOTE.is_file():
        return "", ""
    lines = [x.strip() for x in SOURCE_NOTE.read_text(encoding="utf-8-sig").splitlines() if x.strip()]
    name = lines[1] if len(lines) > 1 else ""
    if name and ("{code}" not in name or "/" in name or "\\" in name):
        sys.exit(f"停下來，沒有產生檔案：{SOURCE_NOTE.name} 第二行要是檔名的樣子，裡面用 {{code}} 代表商品代號（例如 {{code}}_1min.csv），不能有資料夾")
    return (lines[0] if lines else ""), name


SOURCE_NAME = source_note()[1]   # 行情檔另外的檔名樣子（可以沒有）
DATA_DIR = HERE / "歷史資料"   # 這一包裡放行情的地方
LIBRARY_AT = {"K線上": 0, "副圖": 1, "標記": 2}
LIBRARY = HERE / "指標庫.tsv"
STRATEGY = HERE / "策略.tsv"
STRATEGY_KEYS = {"名稱": "nm", "分類": "cat", "做多": "L", "多單出場": "XL", "做空": "S", "空單出場": "XS", "當沖": "day", "口數": "q", "多單分批出場": "pl", "空單分批出場": "ps"}
STRATEGY_MANY = ("pl", "ps")   # 可以寫好幾列的項目（放進 meta 時是一串）
STRATEGY_PART = re.compile(r"\d{1,4}\s*(?:口\s*[:：,，]?|[:：,，])\s*\S.*")   # 分批出場：幾口、空一格、條件
LIBRARY_COLS = ("代號", "名稱", "分類", "畫在哪", "公式", "參數", "說明")
LIBRARY_WORDS = {"O", "H", "L", "C", "V", "OPEN", "HIGH", "LOW", "CLOSE", "VOLUME", "SMA", "EMA", "STD", "SUM", "HHV", "LLV", "REF", "ABS", "NOT", "MAX", "MIN", "CROSS", "TIME", "ENTRY", "ENTRYHIGH", "ENTRYLOW", "ENTRYBARS", "EHHV", "ELLV"}   # 公式裡已經有意思的字，參數不能叫這些
TEMPLATE, OUTPUT, MARK = HERE / "模板.html", HERE / "Magician.html", "<!--DATA-->"


def stop(msg):
    sys.exit("停下來，沒有產生檔案：" + msg)


def source_dir():
    """1 分 K 放在哪個資料夾：指令後面給的，或「來源路徑.txt」裡寫的。"""
    if len(sys.argv) > 1:
        folder = Path(sys.argv[1])
    elif source_note()[0]:
        folder = Path(source_note()[0])
    elif DATA_DIR.is_dir():
        folder = DATA_DIR
    else:
        stop(f"不知道 1 分 K 放在哪裡。請把行情放進這個資料夾裡的「{DATA_DIR.name}」，或在指令後面加上資料夾，或放一個「來源路徑.txt」（裡面一行路徑）")
    if not folder.is_dir():
        stop(f"找不到放 1 分 K 的資料夾：{folder}")
    return folder


def whole(text, what):
    """欄位要是整數（口數）。"""
    try:
        x = float(text)
    except (TypeError, ValueError):
        stop(f"{what} 不是數字：{text!r}")
    if x != int(x) or x < 0:
        stop(f"{what} 要是不小於 0 的整數：{text}")
    return int(x)


def price(text, k, what):
    """價格 → 乘上 10 的小數位次方後的整數（k）。小數比商品設定的多就停下來。"""
    try:
        x = float(text) * k
    except (TypeError, ValueError):
        stop(f"{what} 不是數字：{text!r}")
    q = round(x)
    if abs(x - q) > 1e-6 * max(1.0, abs(x)) or not 0 < q < 1 << 40:
        stop(f"{what} 的價格 {text} 對不上這個商品設定的小數位（PRODUCTS 的 dec；沒寫就是整數），或者不是正的")
    return q


def minute(text):
    """帶時區的時間字串 → UTC 從 1970 年起算的第幾分鐘。沒寫時區的不收（不然會被當成這台電腦的時區）。"""
    t = dt.datetime.fromisoformat(text)
    if t.tzinfo is None:
        stop(f"時間沒有寫時區：{text}")
    return int(t.timestamp()) // 60


def put(buf, x):
    """把一個不小於 0 的整數寫成變長位元組。"""
    if x < 0 or x >= 1 << 28:
        stop(f"數字超出可存的範圍：{x}")
    while x >= 0x80:
        buf.append((x & 0x7F) | 0x80)
        x >>= 7
    buf.append(x)


def zig(x):
    """有正負的整數 → 不小於 0 的整數（0,-1,1,-2 → 0,1,2,3）。"""
    return (x << 1) if x >= 0 else ((-x << 1) - 1)


FULL_COLS = ("trading_date", "session", "commodityid", "session_start", "bar_start", "open", "high", "low", "close", "volume")
# 簡單格式的欄位名稱（不分大小寫）。date＋clock 是日期、時間分兩欄的寫法
ALIASES = {
    "time": ("time", "datetime", "date_time", "timestamp", "bar_start", "時間", "日期時間"),
    "date": ("date", "日期"),
    "open": ("open", "o", "開", "開盤", "開盤價"), "high": ("high", "h", "高", "最高", "最高價"),
    "low": ("low", "l", "低", "最低", "最低價"), "close": ("close", "c", "收", "收盤", "收盤價"),
    "volume": ("volume", "vol", "v", "量", "成交量", "口數"),
    "contract": ("contract", "commodityid", "symbol", "合約", "合約代號"),
}
XLSX_NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def read_xlsx(path):
    """只用內建功能讀 .xlsx 的第一張工作表。回傳一列一個 list；儲存格是文字，或數字（float）。空的是 ""。"""
    try:
        with zipfile.ZipFile(path) as z:
            names = z.namelist()
            sheets = sorted((n for n in names if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)), key=lambda n: int(re.search(r"\d+", n.rsplit("/", 1)[1]).group()))
            if not sheets:
                stop(f"{path.name} 裡找不到工作表")
            shared = []
            if "xl/sharedStrings.xml" in names:
                for si in ET.fromstring(z.read("xl/sharedStrings.xml")).iter(XLSX_NS + "si"):
                    shared.append("".join(t.text or "" for t in si.iter(XLSX_NS + "t")))
            root = ET.fromstring(z.read(sheets[0]))
    except (zipfile.BadZipFile, ET.ParseError, KeyError) as e:
        stop(f"{path.name} 讀不出來（要是 .xlsx）：{e}")
    out = []
    for row in root.iter(XLSX_NS + "row"):
        cells = []
        for c in row.iter(XLSX_NS + "c"):
            ref, col = c.get("r") or "", 0
            for ch in ref:
                if not ch.isalpha():
                    break
                col = col * 26 + (ord(ch.upper()) - 64)
            col = col - 1 if col else len(cells)
            kind, v = c.get("t"), c.find(XLSX_NS + "v")
            if kind == "inlineStr":
                val = "".join(t.text or "" for t in c.iter(XLSX_NS + "t"))
            elif v is None or v.text is None:
                val = ""
            elif kind == "s":
                val = shared[int(v.text)]
            elif kind in ("str", "e"):
                val = v.text
            else:
                val = float(v.text)
            while len(cells) < col:
                cells.append("")
            cells.append(val)
        out.append(cells)
    return out


def load_table(path):
    """行情檔 → （欄位名稱, 一列一個 list）。CSV 的每一格是文字；Excel 的數字格是 float。"""
    if path.suffix.lower() == ".xlsx":
        rows = read_xlsx(path)
    else:
        # 一次讀進記憶體就關檔：占住來源檔的時間越短越好，免得擋到正在更新它的程式
        rows = list(csv.reader(path.read_text(encoding="utf-8-sig").splitlines()))
    rows = [r for r in rows if any(x != "" and x is not None for x in r)]
    if len(rows) < 2:
        stop(f"{path.name} 沒有資料")
    return [str(x).strip() for x in rows[0]], rows[1:]


def find_source(folder, code):
    """這個商品的行情檔：<代號>.csv、<代號>.xlsx，或「來源路徑.txt」第二行寫的檔名樣子。"""
    names = [code + ".csv", code + ".xlsx"] + ([SOURCE_NAME.replace("{code}", code)] if SOURCE_NAME else [])
    for f in (folder / x for x in names):
        if f.is_file():
            return f
    if (folder / (code + ".xls")).is_file():
        stop(f"{code}.xls 是舊的 Excel 格式，讀不了。請用 Excel 另存成 .xlsx 或 CSV")
    stop(f"在 {folder} 找不到 {code} 的行情（檔名要是 {code}.csv 或 {code}.xlsx）。還沒有行情的商品，請在 PRODUCTS 那一筆加上 \"bars\": False")


def local_zone(ex):
    """這個交易所當地的時區。先用 Python 內建的時區資料；這台沒有的話，用 EXCHANGES 寫的固定時差（utc）。"""
    E = EXCHANGES[ex]
    try:
        import zoneinfo
        return zoneinfo.ZoneInfo(E["tz"])
    except Exception:
        if "utc" in E:
            return dt.timezone(dt.timedelta(hours=E["utc"]))
    stop(f"這台電腦的 Python 沒有時區資料，沒辦法把 {E['name']} 的時間換成當地時間。兩個辦法擇一：\n"
         f"  1. 行情檔改用完整的格式（自己寫好交易日、盤別、每盤開盤時間，時間帶時區），這支程式開頭有寫\n"
         f"  2. 在命令列執行 python -m pip install tzdata（只是補上時區資料）")


TIME_RE = re.compile(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$", re.I)


def to_minute(val, zone, what):
    """簡單格式的時間 → UTC 的第幾分鐘。文字有寫時區就照它；沒寫、或是 Excel 的日期格，都當成交易所當地的時間。秒數捨去。"""
    if isinstance(val, float):   # Excel 存日期的方式：從 1899-12-30 起算第幾天
        t = dt.datetime(1899, 12, 30) + dt.timedelta(seconds=round(val * 86400))
        return int(t.replace(tzinfo=zone).timestamp()) // 60
    m = TIME_RE.fullmatch(str(val).strip())
    if not m:
        stop(f"{what} 的時間看不懂：{val!r}。要寫成 2026-01-05 08:45 這樣（後面可以加秒和時區，例如 2026-01-05 08:45:00+08:00）")
    y, mo, d, hh, mi, _, off = m.groups()
    try:
        t = dt.datetime(int(y), int(mo), int(d), int(hh or 0), int(mi or 0))
    except ValueError:
        stop(f"{what} 的時間不對：{val!r}")
    if off:
        off = off.upper().replace(":", "")
        tz = dt.timezone.utc if off == "Z" else dt.timezone((1 if off[0] == "+" else -1) * dt.timedelta(hours=int(off[1:3]), minutes=int(off[3:5])))
    else:
        tz = zone
    return int(t.replace(tzinfo=tz).timestamp()) // 60


def simple_bars(P, path, head, rows, sessions, k):
    """簡單格式（時間、開高低收量）→ 每一根：(交易日, 第幾種盤, 這盤開盤是 UTC 第幾分鐘, 這一根是 UTC 第幾分鐘, 合約, 開, 高, 低, 收, 量)。"""
    code, name = P["code"], path.name
    low = [h.lower() for h in head]
    col = {key: next((low.index(a) for a in names if a in low), None) for key, names in ALIASES.items()}
    if col["date"] is not None and col["time"] is None:
        stop(f"{name} 有日期欄、沒有時間欄")
    lack = [z for key, z in (("time", "時間"), ("open", "開"), ("high", "高"), ("low", "低"), ("close", "收"), ("volume", "量")) if col[key] is None]
    if lack:
        stop(f"{name} 第一列（欄位名稱）找不到這幾欄：{'、'.join(lack)}。認得的名稱寫在這支程式開頭")
    zone, end = local_zone(P["ex"]), P.get("stamp") == "end"
    opens, lens, last = [clock(x[3]) for x in sessions], [x[4] for x in sessions], len(sessions) - 1
    get = lambda r, key: r[col[key]] if col[key] is not None and col[key] < len(r) else ""
    bars, out_n, out_first = [], 0, None
    for no, r in enumerate(rows, 2):
        where = f"{name} 第 {no} 列"
        tv = get(r, "time")
        if col["date"] is not None:   # 日期、時間分兩欄
            dv = get(r, "date")
            tv = dv + tv if isinstance(dv, float) and isinstance(tv, float) else f"{str(dv).strip().split(' ')[0]} {str(tv).strip()}"
        t = to_minute(tv, zone, where) - (1 if end else 0)
        loc = dt.datetime.fromtimestamp(t * 60, zone)
        mod, best = loc.hour * 60 + loc.minute, None
        for i, op in enumerate(opens):   # 落在哪一種盤裡；剛好在收盤那一分鐘的零星一根也算那一盤的
            off = (mod - op) % 1440
            if off < lens[i] and (best is None or off < best[1]):
                best = (i, off)
        if best is None:
            best = next(((i, lens[i]) for i, op in enumerate(opens) if (mod - op) % 1440 == lens[i]), None)
        if best is None:
            out_n, out_first = out_n + 1, out_first or str(tv)
            continue
        o, h, l, c = (price(get(r, key), k, f"{where} 的{z}") for key, z in (("open", "開"), ("high", "高"), ("low", "低"), ("close", "收")))
        v = whole(get(r, "volume"), f"{where} 的量")
        con = str(get(r, "contract")).strip() or code
        bars.append([0, best[0], t - best[1], t, con, o, h, l, c, v])
    if out_n:
        if out_n > len(rows) * 0.2:
            stop(f"{name} 有 {out_n:,} 根（超過兩成）不在 {code} 設定的交易時間裡，第一根是 {out_first}。請核對 EXCHANGES／PRODUCTS 的開盤時間、時區，"
                 f"或行情的時間標的是不是結束時間（是的話在 PRODUCTS 加 \"stamp\": \"end\"）")
        print(f"  {code}：有 {out_n:,} 根不在設定的交易時間裡，沒用到（第一根是 {out_first}）")
    if not bars:
        stop(f"{name} 沒有任何一根在設定的交易時間裡")
    bars.sort(key=lambda x: x[3])   # 來源倒著排、或幾段接起來的，都照時間排好
    for a, b2 in zip(bars, bars[1:]):
        if a[3] == b2[3]:
            stop(f"{name} 同一分鐘有兩列（{dt.datetime.fromtimestamp(a[3] * 60, zone):%Y-%m-%d %H:%M}）。這裡只收 1 分 K，一分鐘一列")
    # 交易日：一盤一盤看。最後一種盤（例如日盤）收盤那天就是交易日；它前面緊接著的盤（例如夜盤）算同一個交易日
    groups = []
    for x in bars:
        if not groups or groups[-1]["st"] != x[2] or groups[-1]["ty"] != x[1]:
            groups.append({"st": x[2], "ty": x[1], "rows": [], "d": None})
        groups[-1]["rows"].append(x)
    day_of = lambda st, ty: dt.datetime.fromtimestamp((st + lens[ty] - 1) * 60, zone).date()

    def expected(g):   # 後面沒有接上最後一種盤的：照設定推它本來該算哪一天（最後一種盤下一次開盤的那個交易日，遇到六日往後移到週一）
        loc = dt.datetime.fromtimestamp(g["st"] * 60, zone)
        wait = (opens[last] - (loc.hour * 60 + loc.minute)) % 1440
        d = day_of(g["st"] + wait, last)
        while d.weekday() >= 5:
            d += dt.timedelta(days=1)
        return d

    for i, g in enumerate(groups):
        if g["ty"] != last:
            continue
        g["d"] = day_of(g["st"], last)
        j, ty = i - 1, last
        while j >= 0 and groups[j]["d"] is None and groups[j]["ty"] < ty and g["st"] - (groups[j]["st"] + lens[groups[j]["ty"]]) <= 12 * 1440:
            groups[j]["d"], ty = g["d"], groups[j]["ty"]   # 連假前的夜盤算連假後第一個交易日；隔了 12 天以上當成資料中間缺了一段，不接
            j -= 1
    for g in groups:
        d = g["d"] or expected(g)
        for x in g["rows"]:
            x[0] = d.year * 10000 + d.month * 100 + d.day
    gaps = sum(1 for a, b2 in zip(bars, bars[1:]) if a[2] == b2[2] and b2[3] - a[3] > 1)
    if gaps > len(bars) * 0.5:
        print(f"  注意：{code} 的行情大多不是一分鐘接一分鐘，看起來不是 1 分 K。這裡是照 1 分 K 處理的，週期會不對")
    return bars


def full_bars(code, path, head, rows, kinds, k):
    """完整格式：交易日、盤別、每盤開盤時間都照檔案寫的。回傳的樣子跟 simple_bars 一樣。"""
    ix = {h: i for i, h in enumerate(head)}
    bars = []
    for r in rows:
        g = lambda c: r[ix[c]] if ix[c] < len(r) else ""
        if g("session") not in kinds:
            stop(f"{code} 有看不懂的盤別：{g('session')}")
        o, h, l, c = (price(g(z), k, f"{code} {g('bar_start')} 的 {z}") for z in ("open", "high", "low", "close"))
        v = whole(g("volume"), "volume")
        bars.append([int(str(g("trading_date")).replace("-", "")), kinds[g("session")], minute(g("session_start")), minute(g("bar_start")), g("commodityid"), o, h, l, c, v])
    return bars


def read_product(folder, code, kinds):
    """讀一個商品的 1 分 K。kinds：盤別的字 → 第幾種盤。回傳（各盤的資料, 六欄位元組, 根數, 有哪些交易日, 每一根是 UTC 的第幾分鐘）。"""
    P = next(p for p in PRODUCTS if p["code"] == code)
    path, k = find_source(folder, code), 10 ** P.get("dec", 0)
    head, rows = load_table(path)
    strict = all(c in head for c in FULL_COLS)
    if strict:
        bars = full_bars(code, path, head, rows, kinds, k)
    else:
        bars = simple_bars(P, path, head, rows, sessions_of(P)[0], k)
    ses, seen, cols, n, prev_close, cur, days, mins = [], set(), [bytearray() for _ in range(6)], 0, 0, None, set(), []
    for d, ty, start, t, con, o, h, l, c, v in bars:
        key = (d, ty)
        when = f"{code} 交易日 {d} 第 {ty + 1} 種盤"
        if cur is None or cur["key"] != key:
            if key in seen:
                stop(f"{when} 在檔案裡被拆成兩段")
            seen.add(key)
            cur = {"key": key, "d": d, "ty": ty, "st": start, "n": 0, "c": con, "off": 0}
            ses.append(cur)
        off = t - start
        if off < cur["off"] or (cur["n"] and off == cur["off"]) or start != cur["st"]:
            stop(f"{when} 的時間順序不對")
        if con != cur["c"]:   # 一盤裡面換了合約：完整格式當成資料有錯；簡單格式照這盤一開始的合約算
            if strict:
                stop(f"{when} 裡面換了合約（{cur['c']} → {con}）")
            con = cur["c"]
        if h < max(o, c) or l > min(o, c):
            stop(f"{when} 開盤後第 {off} 分鐘那一根，高低價跟開收價對不上")
        put(cols[0], off - cur["off"])       # 離上一根幾分鐘（每盤第一根是離開盤幾分鐘）
        put(cols[1], zig(o - prev_close))    # 開盤 − 上一根收盤
        put(cols[2], h - max(o, c))          # 上影線
        put(cols[3], min(o, c) - l)          # 下影線
        put(cols[4], zig(c - o))             # 收盤 − 開盤
        put(cols[5], v)                      # 成交口數
        cur["off"], prev_close = off, c
        cur["n"] += 1
        n += 1
        days.add(d)
        mins.append(start + off)
    if n < 2 or len(days) < 2:
        stop(f"{code} 的資料太少")
    return ses, cols, n, sorted(days), mins


def read_library():
    """讀「指標庫.tsv」。沒有這個檔就是沒有指標庫。回傳 [[代號, 名稱, 分類, 畫在哪, 公式, [[參數名, 預設], ...], 說明]]。公式本身由網頁檢查。"""
    if not LIBRARY.is_file():
        return []
    name = LIBRARY.name
    lines = LIBRARY.read_text(encoding="utf-8-sig").splitlines()
    if not lines or tuple(lines[0].split("\t")) != LIBRARY_COLS:
        stop(f"{name} 第一列要是這幾欄（用 tab 分隔）：{'、'.join(LIBRARY_COLS)}")
    out = []
    for no, line in enumerate(lines[1:], 2):
        if not line.strip():
            continue
        cells = [x.strip() for x in line.split("\t")]
        where = f"{name} 第 {no} 列"
        if len(cells) < 5 or len(cells) > len(LIBRARY_COLS) or not all(cells[:5]):
            stop(f"{where} 要有 {len(LIBRARY_COLS)} 欄，前 5 欄（代號到公式）都要填")
        cells += [""] * (len(LIBRARY_COLS) - len(cells))
        lid, nm, cat, at, formula, params, note = cells
        if not re.fullmatch(r"[A-Za-z0-9_]{1,40}", lid):
            stop(f"{where}：代號 {lid} 只能用英文、數字、底線，最多 40 個字")
        if any(x[0] == lid for x in out):
            stop(f"{where}：代號 {lid} 重複了")
        if at not in LIBRARY_AT:
            stop(f"{where}：畫在哪要寫 {'、'.join(LIBRARY_AT)} 其中一個")
        if len(formula) > 2000:
            stop(f"{where}：公式太長了（最多 2000 個字）")
        ps = []
        for part in filter(None, (x.strip() for x in re.split(r"[,，]", params))):
            m = re.fullmatch(r"([A-Z][A-Z0-9]{0,3})\s*[=＝]\s*(\d{1,7}(?:\.\d{1,4})?)", part)
            if not m:
                stop(f"{where}：參數「{part}」看不懂。要寫成 N=20 這樣：名稱用大寫英文字母開頭、最多 4 個英數字，數字不能是負的、小數最多 4 位")
            if m.group(1) in LIBRARY_WORDS or any(q[0] == m.group(1) for q in ps):
                stop(f"{where}：參數名稱 {m.group(1)} 不能用（跟公式裡本來就有的字撞名，或是重複了）")
            v = float(m.group(2))
            if v > 1e6:
                stop(f"{where}：參數 {m.group(1)} 最大 1,000,000")
            ps.append([m.group(1), int(v) if v == int(v) else v])
        if len(ps) > 4:
            stop(f"{where}：參數最多 4 個")
        out.append([lid, nm, cat, LIBRARY_AT[at], formula, ps, note])
    return out


def read_strategies():
    """讀「策略.tsv」。沒有這個檔就是沒有策略。回傳 [{nm 名稱, L 做多, XL 多單出場, S 做空, XS 空單出場, day 當沖, q 口數, pl／ps 分批出場（一串）}]（只有寫了的）；每一個從「名稱」那一列開始。條件本身由網頁檢查。"""
    if not STRATEGY.is_file():
        return []
    name, out, cur = STRATEGY.name, [], None
    for no, line in enumerate(STRATEGY.read_text(encoding="utf-8-sig").splitlines(), 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        cells = [x.strip() for x in line.split("\t")]
        where = f"{name} 第 {no} 列"
        if len(cells) != 2 or cells[0] not in STRATEGY_KEYS:
            stop(f"{where} 要是兩欄（用 tab 分隔）：前面寫 {'、'.join(STRATEGY_KEYS)} 其中一個，後面寫內容")
        key = STRATEGY_KEYS[cells[0]]
        if cur is None or key == "nm":   # 「名稱」開始一個新的策略
            cur = {}
            out.append(cur)
        if key in cur and key not in STRATEGY_MANY:
            stop(f"{where}：「{cells[0]}」重複了。要寫另一個策略，先寫一列「名稱」")
        if not cells[1] or len(cells[1]) > 2000:
            stop(f"{where}：「{cells[0]}」後面要有內容，最多 2000 個字")
        if key in STRATEGY_MANY:
            if not STRATEGY_PART.fullmatch(cells[1]):
                stop(f"{where}：「{cells[0]}」要寫成「幾口、空一格、條件」，例如：1口 C>=ENTRY+50")
            cur.setdefault(key, []).append(cells[1])
            if len(cur[key]) > 20:
                stop(f"{where}：「{cells[0]}」最多 20 列")
            continue
        cur[key] = cells[1]
    for i, one in enumerate(out, 1):
        if "day" in one and one["day"] not in ("是", "否"):
            stop(f"{name} 第 {i} 個策略：「當沖」後面寫「是」或「否」")
        if "q" in one and not (re.fullmatch(r"\d{1,4}\s*口?", one["q"]) and int(re.match(r"\d+", one["q"]).group()) >= 1):
            stop(f"{name} 第 {i} 個策略：「口數」要寫 1～9999 的整數")
        who = f"{name} 第 {i} 個策略{'「' + one['nm'] + '」' if one.get('nm') else ''}"
        if "L" not in one and "S" not in one:
            stop(f"{who}：「做多」「做空」至少要寫一個")
        for side, ext, a, b in (("L", "XL", "做多", "多單出場"), ("S", "XS", "做空", "空單出場")):
            if side in one and ext not in one:   # 出場條件一定要自己寫，不會自動用另一邊的進場條件出場
                stop(f"{who}：有寫「{a}」就要寫「{b}」，出場條件要自己寫")
    if len(out) > 200:
        stop(f"{name}：策略最多 200 個，現在有 {len(out)} 個")
    return out


def clock(text):
    """'08:45' → 當天第幾分鐘；寫得不對回 None。"""
    parts = text.split(":") if isinstance(text, str) else []
    if len(parts) != 2 or not all(x.isascii() and x.isdigit() and 1 <= len(x) <= 2 for x in parts):
        return None
    h, m = int(parts[0]), int(parts[1])
    return h * 60 + m if h < 24 and m < 60 else None


def check_sessions(where, ses, early):
    """一組盤（交易所的，或商品自己的）有沒有寫對。"""
    if not isinstance(ses, (list, tuple)) or not 1 <= len(ses) <= 8:
        stop(f"{where} 的 sessions 要列 1～8 種盤")
    for k in ses:
        if (not isinstance(k, (list, tuple)) or len(k) != 5 or not all(isinstance(x, str) for x in k[:4]) or not k[0] or not k[1]
                or clock(k[3]) is None or type(k[4]) is not int or not 1 <= k[4] <= 1440):
            stop(f"{where} 的每種盤要寫成（來源檔 session 欄的字, 名稱, 簡稱, 當地幾點開盤, 開幾分鐘），"
                 f"開盤寫成 08:45 這樣，分鐘數是 1～1440 的整數；這一筆不對：{k!r}")
    words = [k[0] for k in ses]
    if len(set(words)) != len(words):
        stop(f"{where} 的 sessions 裡，來源檔 session 欄的字重複了")
    if early is not None:
        if (not isinstance(early, (list, tuple)) or len(early) != 2 or early[0] not in words
                or type(early[1]) is not int or not 1 <= early[1] <= ses[words.index(early[0])][4]):
            stop(f"{where} 的 early 要寫成（哪一種盤, 提早收那天開幾分鐘）：盤要是 sessions 裡有的，分鐘數不能比平常長；現在是 {early!r}")


def check_setup():
    """EXCHANGES、PRODUCTS 有沒有填對。填錯就講清楚停下來，不要等到畫出來才發現不對。"""
    for ex, E in EXCHANGES.items():
        where = f"EXCHANGES 的 {ex}"
        if not isinstance(E, dict) or not all(isinstance(E.get(k), str) and E[k] for k in ("name", "tz")):
            stop(f"{where} 要有 name（名稱）和 tz（時區名稱）")
        check_sessions(where, E.get("sessions"), E.get("early"))
    known = {"ex", "code", "name", "full", "pv", "bars", "sessions", "early", "dec", "stamp"}
    for P in PRODUCTS:
        if not isinstance(P, dict) or not all(isinstance(P.get(k), str) and P[k] for k in ("ex", "code", "name", "full")):
            stop(f"PRODUCTS 的每一筆都要有 ex、code、name、full（都是文字）；這一筆不對：{P!r}")
        where = f"PRODUCTS 的 {P['code']}"
        if set(P) - known:
            stop(f"{where} 有看不懂的項目：{sorted(set(P) - known)}")
        if "pv" not in P or (P["pv"] is not None and (type(P["pv"]) not in (int, float) or not 0 < P["pv"] < 1e9)):
            stop(f"{where} 的 pv（一點多少錢）要是大於 0 的數字，不知道就寫 None")
        if type(P.get("dec", 0)) is not int or not 0 <= P.get("dec", 0) <= 6:
            stop(f"{where} 的 dec（價格有幾位小數）要是 0～6 的整數，整數價格就不要寫這一項")
        if P.get("stamp", "start") not in ("start", "end"):
            stop(f"{where} 的 stamp 只能寫 \"end\"（行情的時間標的是結束），標的是開始就不要寫這一項")
        if type(P.get("bars", True)) is not bool:
            stop(f"{where} 的 bars 只能寫 False（還沒有行情），有行情就不要寫這一項")
        if P["ex"] not in EXCHANGES:
            stop(f"{where} 的交易所 {P['ex']} 不在 EXCHANGES 裡")
        if "sessions" in P:
            check_sessions(where, P["sessions"], P.get("early"))
        elif "early" in P:
            stop(f"{where}：只寫 early 沒寫 sessions。商品要用自己的盤，就兩個都寫")
    if len({P["code"] for P in PRODUCTS}) != len(PRODUCTS):
        stop("PRODUCTS 裡有重複的商品代號")
    if not any(P.get("bars", True) for P in PRODUCTS):
        stop("PRODUCTS 裡沒有任何一個有行情的商品")


def sessions_of(P):
    """這個商品用哪一組盤、結算日提早收的規則：商品自己有寫就用自己的，不然用交易所的。"""
    if "sessions" in P:
        return P["sessions"], P.get("early")
    return EXCHANGES[P["ex"]]["sessions"], EXCHANGES[P["ex"]].get("early")


def build_product(folder, P):
    """回傳（放進 meta 的商品資料, 壓好的行情；還沒有行情的商品是 None, 每一根 1 分 K 是 UTC 的第幾分鐘）。"""
    code, (sessions, early) = P["code"], sessions_of(P)
    # 每種盤：名稱、簡稱、當地開盤是當天第幾分鐘、開幾分鐘（還沒有行情時，網頁用它寫交易時間）
    info = {"ex": P["ex"], "code": code, "name": P["name"], "full": P["full"], "pv": P["pv"], "dec": P.get("dec", 0),
            "kinds": [[k[1], k[2], clock(k[3]), k[4]] for k in sessions], "n": 0, "ses": []}
    if not P.get("bars", True):
        return info, None, []
    kinds = {k[0]: i for i, k in enumerate(sessions)}
    lens = [k[4] for k in sessions]
    early_kind, early_len = (kinds[early[0]], early[1]) if early else (None, 0)
    ses, cols, n, days, mins = read_product(folder, code, kinds)
    rows = []
    for i, s in enumerate(ses):
        nxt = ses[i + 1] if i + 1 < len(ses) else None
        # 結算日提早收盤（臺灣期交所：日盤 13:30 收）：這盤停在提早收的時間前後，而且下一盤換了合約；
        # 最後一盤沒有下一盤，只看它是不是剛好停在那個時間前後
        settle = int(s["ty"] == early_kind and ((nxt is not None and nxt["c"] != s["c"] and s["off"] <= early_len)
                                                or (nxt is None and s["off"] in (early_len - 1, early_len))))
        length = early_len if settle else lens[s["ty"]]
        if s["off"] > length:   # 設定的盤長比資料短：不停下來的話，後面的 K 棒會全部被擠進最後一根
            stop(f"{code} 交易日 {s['d']} 的{sessions[s['ty']][1]}：最後一根在開盤後第 {s['off']} 分鐘，"
                 f"超過設定的 {length} 分鐘。請核對這種盤開幾分鐘")
        # 每一盤：交易日、第幾種盤、開盤是 UTC 的第幾分鐘、根數、合約、是不是結算日、這盤開幾分鐘
        rows.append([s["d"], s["ty"], s["st"], s["n"], s["c"], settle, length])
    raw = b"KB2\0" + struct.pack("<II", n, len(cols)) + b"".join(struct.pack("<I", len(c)) for c in cols) + b"".join(bytes(c) for c in cols)
    packed = base64.b64encode(gzip.compress(raw, compresslevel=9, mtime=0)).decode("ascii")
    info.update({"n": n, "from": days[0], "to": days[-1], "contract": ses[-1]["c"], "ses": rows})
    return info, packed, mins


def main():
    if not TEMPLATE.is_file():
        stop("找不到 模板.html")
    tpl = TEMPLATE.read_text(encoding="utf-8")
    if tpl.count(MARK) != 1:
        stop(f"模板.html 裡要剛好有一個 {MARK}")
    check_setup()
    folder = source_dir()
    library = read_library()
    strategies = read_strategies()
    products, blocks = [], []
    for P in PRODUCTS:
        info, packed, mins = build_product(folder, P)
        products.append(info)
        if packed is None:
            print(f"{P['name']} {P['code']}：設定成還沒有行情，只放名稱與交易時間")
            continue
        blocks.append(f'<script type="application/octet-stream" id="bars-{P["code"]}">{packed}</script>')
        print(f"{P['name']} {P['code']}：{info['n']:,} 根 1 分 K，{len(info['ses'])} 盤，交易日 {info['from']}～{info['to']}，放進檔案 {len(packed) / 1e6:.2f} MB")
    used = list(dict.fromkeys(p["ex"] for p in products))
    for ex in used:   # 同一個交易所、盤別一樣、有行情的商品，最後一盤應該一樣
        groups = {}
        for p in products:
            if p["ex"] == ex and p["ses"]:
                groups.setdefault(json.dumps(p["kinds"]), set()).add(tuple(p["ses"][-1][:2]))
        if any(len(g) > 1 for g in groups.values()):
            print(f"注意：{EXCHANGES[ex]['name']}幾個商品的最後一盤不一樣，來源可能還在更新中；等它更新完再執行一次。")
    if library:
        print(f"指標庫：{len(library)} 個指標")
    exchanges = [{"code": ex, "name": EXCHANGES[ex]["name"], "tz": EXCHANGES[ex]["tz"], "city": EXCHANGES[ex].get("city", "")} for ex in used]
    meta = {"v": 4, "enc": "gz", "built": dt.datetime.now().strftime("%Y-%m-%d %H:%M"), "exchanges": exchanges, "products": products,
            "lib": library}
    if strategies:
        meta["strats"] = strategies
        print(f"策略：{len(strategies)} 個（" + "、".join(x.get("nm") or "沒取名字" for x in strategies) + "）")
    # 放進 <script> 裡的 JSON：把 < 換掉，裡面的字就不可能被當成標籤
    head = '<script type="application/json" id="meta">' + json.dumps(meta, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c") + "</script>"
    out = tpl.replace(MARK, "\n".join([head] + blocks))
    tmp = OUTPUT.with_name(OUTPUT.name + ".tmp")
    try:
        tmp.write_text(out, encoding="utf-8", newline="\n")
        os.replace(tmp, OUTPUT)   # 先寫暫存檔，寫完整了才換掉舊的
    finally:
        tmp.unlink(missing_ok=True)   # 中途失敗時不留下半個檔
    print(f"寫好了：{OUTPUT.name}（{OUTPUT.stat().st_size / 1e6:.2f} MB）")


if __name__ == "__main__":
    main()
