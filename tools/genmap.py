W,H=52,42
g=[['#']*W for _ in range(H)]
def carve(x0,y0,x1,y1,ch='.'):
    for y in range(y0,y1+1):
        for x in range(x0,x1+1):
            g[y][x]=ch
def fill(x0,y0,x1,y1,ch):
    for y in range(y0,y1+1):
        for x in range(x0,x1+1):
            g[y][x]=ch
def put(x,y,ch): g[y][x]=ch
# start room
carve(3,30,14,38)
# corridor start->hangar
carve(15,33,20,35)
# hangar
carve(21,24,36,38)
# hangar -> courtyard
carve(37,31,37,33)
carve(38,20,48,38)
# courtyard -> key room corridor
carve(43,16,45,19)
# key room
carve(33,4,48,15)
# key room -> exit hall corridor
carve(29,9,32,11)
# exit hall
carve(13,4,28,15)
# hangar -> exit hall loop
carve(30,16,31,23)
# exit hall - gate line
for y in range(8,11): put(23,y,'D')
# exit trigger
fill(14,8,17,10,'X')
# acid pool courtyard
fill(41,27,46,32,'~')
# some floor variation/hell ground
# pillars key room
for (x,y) in [(36,7),(36,12),(42,7),(42,12),(46,11)]: put(x,y,'%')
# hell walls in courtyard and key room (convert boundary walls)
def hellify(x0,y0,x1,y1):
    for y in range(y0,y1+1):
        for x in range(x0,x1+1):
            if g[y][x]=='#': g[y][x]='%'
hellify(32,3,49,16)   # key room incl walls
hellify(37,19,49,39)  # courtyard walls
hellify(42,16,46,19)  # corridor
# door frame accent
# crates in hangar
for (x,y) in [(24,26),(25,26),(24,27),(32,35),(33,35),(33,34),(28,31)]: put(x,y,'B')
# barrels
for (x,y) in [(35,36),(22,29),(42,24),(47,31),(39,13),(44,9)]: put(x,y,'b')
# torches
for (x,y) in [(3,31),(14,31),(14,37),(21,25),(35,37),(38,21),(48,36),(34,14),(47,4),(14,5),(27,14)]: put(x,y,'t')
# pickups
put(12,31,'g')     # shotgun start room
put(4,37,'H')      # health
put(11,37,'A')     # armor start room? maybe hidden-ish
put(22,37,'H')
put(47,37,'A')
put(39,24,'H')
put(35,5,'c')      # chaingun
put(33,14,'H')
put(28,4,'H')
put(46,5,'k')      # red key
put(45,13,'A')
# spawns
put(5,34,'S')
put(26,28,'1')
put(34,37,'1')
put(31,26,'2')
put(22,34,'1')
put(39,35,'1')
put(47,21,'2')
put(40,22,'2')
put(46,35,'3')
put(39,29,'3')
put(39,6,'2')
put(46,14,'1')
put(41,14,'1')
put(47,9,'3')
put(27,6,'1')
put(18,12,'2')
put(28,13,'1')
# output
rows=[''.join(r) for r in g]
for i,r in enumerate(rows): print(f'{i:02d} {r}   {len(r)}')
open('/tmp/map.txt','w').write('\n'.join(rows))
