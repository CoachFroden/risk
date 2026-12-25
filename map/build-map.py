"""Build original game territories from Natural Earth 1:110m public-domain geographic data.
Run with Python + GDAL/OGR (e.g. /usr/bin/python3 on Debian).
"""
from osgeo import ogr, osr
import json, math
from pathlib import Path
ogr.UseExceptions()
root=Path(__file__).resolve().parent
ds=ogr.Open(str(root/'natural-earth-110m.geojson'))
countries={f.GetField('ADM0_A3'): f.GetGeometryRef().Clone() for f in ds.GetLayer()}
# Custom game regions; not a reconstruction of a commercial board.
GROUPS=[
    ('Nord-Amerika','#c6a66c',4, ['Arktisk vest','Canada øst','Grønland','USA vest','USA øst','Mexico','Mellom-Amerika','Karibia']),
    ('Sør-Amerika','#b97864',3,['Orinoco','Andes','Amazonas','Brasil øst','La Plata','Patagonia']),
    ('Europa','#79a7a8',4,['Nord-Atlanteren','Norden','Iberia','Vest-Europa','Sentral-Europa','Øst-Europa','Sør-Europa','Russland vest']),
    ('Afrika','#bf976b',3,['Nord-Afrika','Vest-Afrika','Kongo','Nildalen','Øst-Afrika','Sørlige Afrika']),
    ('Asia','#99ae78',6,['Sibir vest','Sibir øst','Sentral-Asia','Vest-Asia','Arabia','Sør-Asia','Nord-Kina','Sør-Kina','Indokina','Japan og Korea']),
    ('Stillehavet','#a7a2bd',2,['Sundahavet','Australia vest','Australia øst','Sør-Stillehavet'])
]
regions=[{'id':i,'name':name,'group':gi,'capital':i in [4,10,18,24,34,40], 'neighbors':[]} for i,(gi,name) in enumerate((gi,name) for gi,g in enumerate(GROUPS) for name in g[3])]
sets={
 2:'GRL',5:'MEX',6:'PAN CRI NIC HND SLV GTM BLZ',7:'HTI DOM BHS PRI JAM CUB TTO',
 8:'COL VEN GUY SUR',9:'ECU PER BOL',12:'PRY URY',13:'FLK',
 14:'GBR IRL ISL',15:'NOR SWE FIN DNK',16:'ESP PRT',17:'BEL NLD LUX',
 18:'DEU POL CZE SVK AUT CHE HUN',19:'BLR UKR MDA ROU LTU LVA EST',
 20:'ITA GRC BGR ALB HRV SVN BIH MKD SRB MNE KOS',
 22:'SAH MAR DZA TUN LBY',23:'SEN MLI MRT BEN NER NGA TGO GHA CIV GIN GNB LBR SLE BFA GMB',
 24:'TCD CAF COD COG GAB GNQ CMR',25:'EGY SDN SDS',26:'ERI ETH DJI SOM SOL KEN UGA RWA BDI TZA',
 27:'AGO ZMB MWI MOZ ZWE BWA NAM ZAF LSO SWZ MDG',
 30:'KAZ UZB TKM KGZ TJK AFG',31:'TUR GEO ARM AZE SYR LBN ISR PSX JOR IRQ IRN CYP CYN',
 32:'SAU ARE QAT KWT OMN YEM',33:'PAK IND BGD NPL BTN LKA',34:'MNG',35:'TWN',
 36:'MMR THA LAO KHM VNM',37:'JPN PRK KOR',
 38:'IDN PHL TLS BRN',41:'PNG FJI SLB VUT NCL NZL'
}
def rect(x1,y1,x2,y2):
    ring=ogr.Geometry(ogr.wkbLinearRing)
    for x,y in [(x1,y1),(x2,y1),(x2,y2),(x1,y2),(x1,y1)]:ring.AddPoint_2D(x,y)
    g=ogr.Geometry(ogr.wkbPolygon);g.AddGeometry(ring);return g
def parts(g):
    if g is None or g.IsEmpty():return
    if g.GetGeometryName()=='POLYGON':yield g.Clone()
    elif g.GetGeometryName() in ('MULTIPOLYGON','GEOMETRYCOLLECTION'):
        for i in range(g.GetGeometryCount()):yield from parts(g.GetGeometryRef(i))
def clip(code,x1=-180,y1=-90,x2=180,y2=90):
    return countries[code].Intersection(rect(x1,y1,x2,y2))
raw=[[] for _ in regions]
def add(idx,g):
    raw[idx].extend(parts(g))
for idx,codes in sets.items():
    for code in codes.split():add(idx,countries[code])
# Split big land areas along original strategic geographic divisions.
add(0,clip('CAN',x2=-110));add(1,clip('CAN',x1=-110))
for p in parts(countries['USA']):
    e=p.GetEnvelope()
    if e[2]>=50 or e[1]<-140:add(0,p)
    else:
        add(3,p.Intersection(rect(-180,-90,-100,90)))
        add(4,p.Intersection(rect(-100,-90,180,90)))
add(10,clip('BRA',x2=-48));add(11,clip('BRA',x1=-48))
add(9,clip('CHL',y1=-33));add(13,clip('CHL',y2=-33))
add(12,clip('ARG',y1=-36));add(13,clip('ARG',y2=-36))
# Assign overseas French Guyana to Orinoco, mainland France to its European region.
for p in parts(countries['FRA']):
    if p.Centroid().GetX()<-20:add(8,p)
    else:add(17,p)
add(21,clip('RUS',x1=0,x2=60));add(28,clip('RUS',x1=60,x2=100));add(29,clip('RUS',x1=100));add(29,clip('RUS',x2=0))
add(34,clip('CHN',y1=36));add(35,clip('CHN',y2=36))
add(36,clip('MYS',x2=106));add(38,clip('MYS',x1=106))
add(39,clip('AUS',x2=135));add(40,clip('AUS',x1=135))
# Keep the map inclusive of geographical land; Antarctica and remote unplayable islands are not territories.
land=[]
for pp in raw:
    m=ogr.Geometry(ogr.wkbMultiPolygon)
    for p in pp:m.AddGeometry(p)
    u=m.UnionCascaded()
    if not u.IsValid():u=u.MakeValid()
    land.append(u)
assert len(land)==42
# Edges from actual shared land borders. A corner touch alone is not traversable.
for i,a in enumerate(land):
    for j,b in enumerate(land[:i]):
        if a.Intersects(b):
            inter=a.Boundary().Intersection(b.Boundary())
            if inter.Length()>.06:
                regions[i]['neighbors'].append(j);regions[j]['neighbors'].append(i)
# Explicit play routes over oceans, distinct from land borders.
# Route includes coast-to-coast geographic anchors (the Bering crossing is drawn at both map edges).
route_defs=[
 (0,29,[[-169,66],[-180,66]],[ [180,66],[170,65] ]),
 (1,2,[[-62,66],[-51,65]]),(2,14,[[-31,65],[-15,65]]),
 (4,7,[[-81,26],[-79,22]]),(5,7,[[-87,21],[-81,21]]),
 (6,7,[[-83,10],[-76,18]]),(7,8,[[-68,16],[-66,12]]),(11,12,[[-48,-28],[-54,-33]]),
 (14,15,[[1,59],[6,60]]),(14,17,[[0,51],[2,49]]),
 (16,22,[[-5.5,36],[-5.5,34.5]]),(20,22,[[12.5,37],[11,34]]),
 (20,25,[[26,35],[29,31]]),(26,27,[[42,-13],[45,-18]]),
 (27,33,[[46,-22],[72,9]]),(34,37,[[124,40],[127,40]]),
 (35,37,[[122,30],[130,32]]),(35,38,[[120,23],[122,18]]),
 (36,38,[[102,1],[104,-2]]),(38,39,[[120,-9],[120,-18]]),
 (38,41,[[132,-2],[142,-5]]),(40,41,[[152,-33],[170,-43]])
]
# Project (Equal Earth, epsg 8857), with Antarctica excluded.
src=osr.SpatialReference();src.ImportFromEPSG(4326);src.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
dst=osr.SpatialReference();dst.ImportFromEPSG(8857);dst.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
trans=osr.CoordinateTransformation(src,dst)
def project(lon,lat):
    x,y,_=trans.TransformPoint(lon,lat)
    return [round(800+x/23000,1),round(402-y/23000,1)]
def ring_path(r):
    coords=[project(r.GetX(k),r.GetY(k)) for k in range(r.GetPointCount())]
    if len(coords)<4:return ''
    return 'M'+'L'.join(f'{x:g},{y:g}' for x,y in coords)+'Z'
def shape(g):
    return ''.join(ring_path(p.GetGeometryRef(i)) for p in parts(g) for i in range(p.GetGeometryCount()))
# Carefully placed labels; compact labels in Europe are separated by callout lines.
anchors=[
 (-128,61),(-83,58),(-43,72),(-119,40),(-82,38),(-102,23),(-87,13),(-75,20),
 (-66,6),(-74,-13),(-61,-7),(-43,-12),(-58,-26),(-69,-48),
 (-10,54),(17,64),(-5,39),(3,47),(15,51),(28,52),(18,41),(41,60),
 (8,29),(-5,13),(22,2),(30,21),(39,1),(23,-23),
 (80,64),(124,65),(66,44),(43,36),(46,22),(77,23),(103,46),(105,26),(100,14),(137,38),
 (119,-3),(120,-25),(147,-29),(171,-42)]
# Labels shifted only where needed, with line from the region's center.
offset={6:(-15,14),7:(26,-1),14:(-70,-23),15:(-5,-20),16:(-42,21),17:(-75,-2),18:(-14,-19),19:(38,-5),20:(26,28),21:(36,-19),31:(-12,-8),32:(0,10),36:(-5,12),37:(28,0),38:(0,23),41:(-7,15)}
for r,g,a in zip(regions,land,anchors):
    r['path']=shape(g)
    px,py=project(*a); dx,dy=offset.get(r['id'],(0,0))
    r.update({'x':round(px+dx,1),'y':round(py+dy,1),'ax':px,'ay':py})
    r['label']={14:'Nord-Atlanteren',17:'Vest-Eur.',18:'Sentral-Eur.',19:'Øst-Eur.',20:'Sør-Eur.',21:'Russland vest'}.get(r['id'],r['name'])
    if not r['path']:raise RuntimeError('empty territory '+r['name'])
routes=[]
for a,b,*segments in route_defs:
    if b not in regions[a]['neighbors']:
        regions[a]['neighbors'].append(b);regions[b]['neighbors'].append(a)
        for seg in segments:
            coords=[project(*p) for p in seg]
            routes.append({'a':a,'b':b,'d':'M'+'L'.join(f'{x:g},{y:g}' for x,y in coords)})
# Validate all nodes and adjacency.
seen={0};todo=[0]
while todo:
    for n in regions[todo.pop()]['neighbors']:
        if n not in seen:seen.add(n);todo.append(n)
assert len(seen)==42,sorted(set(range(42))-seen)
for r in regions:
    r['neighbors'].sort()
    print(r['id'],r['name'], r['neighbors'])
group_data=[{'n':n,'color':c,'bonus':b,'ids':[r['id'] for r in regions if r['group']==i]} for i,(n,c,b,names) in enumerate(GROUPS)]
out={'groups':group_data,'regions':regions,'routes':routes,'width':1600,'height':770}
(root/'world42.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
print('Generated',len(regions),'regions',len(routes),'sea segments;',sum(len(r['path']) for r in regions),'path characters')
