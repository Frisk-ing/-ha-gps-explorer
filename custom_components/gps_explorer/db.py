import sqlite3, re, datetime
from contextlib import closing
from urllib.parse import urlsplit, unquote
from zoneinfo import ZoneInfo
from .processing import process
DEFAULTS={"url":"sqlite:////config/location.db","table":"location","time":"timestamp","lat":"latitude","lon":"longitude","accuracy":"gps_accuracy","unit":"ms","timezone":"Asia/Shanghai"}
def load(c):
    u=urlsplit(c["url"])
    names=[c[k] for k in ("table","time","lat","lon")]+([c["accuracy"]] if c["accuracy"] else [])
    if not all(re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*",n) for n in names):
        raise ValueError("Invalid identifier")
    tz=ZoneInfo(c.get("timezone","Asia/Shanghai"))
    if u.scheme=="sqlite":
        from pathlib import Path
        conn=sqlite3.connect(Path(unquote(u.path)).resolve().as_uri()+"?mode=ro",uri=True,timeout=10)
    elif u.scheme in ("mysql","mariadb"):
        import pymysql
        conn=pymysql.connect(host=u.hostname,port=u.port or 3306,user=unquote(u.username or ""),password=unquote(u.password or ""),database=unquote(u.path.lstrip("/")),connect_timeout=10,read_timeout=30,charset="utf8mb4")
    else:
        raise ValueError("Unsupported database")
    with closing(conn):
        cur=conn.cursor()
        cur.execute("SELECT "+",".join("`"+c[k]+"`" for k in ("time","lat","lon"))+(","+"`"+c["accuracy"]+"`" if c["accuracy"] else ",0")+" FROM `"+c["table"]+"` ORDER BY `"+c["time"]+"`")
        rows=cur.fetchall()
    out=[]
    for t,a,b,d in rows:
        try:
            if c["unit"]=="seconds": t=float(t)*1000
            elif c["unit"]=="datetime":
                t=datetime.datetime.fromisoformat(str(t))
                t=t.replace(tzinfo=tz) if t.tzinfo is None else t
                t=t.timestamp()*1000
            out.append((t,a,b,d))
        except (ValueError,TypeError,OverflowError): continue
    return process(out)
