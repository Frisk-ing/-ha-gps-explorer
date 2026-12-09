import math, hashlib, json
def distance(a,b):
    x,y=math.radians(b[1]-a[1]),math.radians(b[2]-a[2])
    v=math.sin(x/2)**2+math.cos(math.radians(a[1]))*math.cos(math.radians(b[1]))*math.sin(y/2)**2
    return 12742000*math.asin(min(1,math.sqrt(v)))
def process(rows):
    points=[]; seen=set()
    for t,lat,lon,acc in rows:
        try:
            p=[int(t),float(lat),float(lon),round(float(acc or 0),1)]
            if not all(math.isfinite(x) for x in p) or not (-90<=p[1]<=90 and -180<=p[2]<=180 and 0<p[0]<4102444800000): continue
            key=tuple(p[:3])
            if key in seen: continue
            seen.add(key); points.append(p)
        except (ValueError,TypeError,OverflowError): continue
    points.sort(); stays=[]; i=0
    while i<len(points):
        j=i+1
        while j<len(points) and points[j][0]-points[j-1][0]<=1800000 and distance(points[i],points[j])<=100: j+=1
        if j-i>=2 and points[j-1][0]-points[i][0]>=600000:
            group=points[i:j]
            stays.append([group[0][0],group[-1][0],round(sum(p[1] for p in group)/len(group),6),round(sum(p[2] for p in group)/len(group),6),len(group)])
            i=j
        else: i+=1
    return {"points":points,"stays":stays,"revision":hashlib.sha256(json.dumps(points).encode()).hexdigest()}
