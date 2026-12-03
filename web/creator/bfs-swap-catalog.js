// Labels are local to the preset menu. Each stable option ID describes the source, never the replacement.
function entry(id, en, ko, ja, zh) {
  return { id, label: { en, ko, ja, zh } };
}
function field(labels, rows) {
  return { ...entry(...labels), options: rows.map(row => entry(...row)) };
}
const colors = [
  ["black","Black","검정","黒","黑色"], ["brown","Brown","갈색","茶色","棕色"],
  ["dark-brown","Dark brown","짙은 갈색","こげ茶","深棕色"], ["light-brown","Light brown","연갈색","明るい茶色","浅棕色"],
  ["blond","Blond","금발","金髪","金发"], ["yellow","Yellow","노랑","黄色","黄色"],
  ["orange","Orange","주황","オレンジ","橙色"], ["auburn","Auburn","적갈색","赤褐色","红棕色"],
  ["red","Red","빨강","赤","红色"], ["pink","Pink","분홍","ピンク","粉色"],
  ["purple","Purple","보라","紫","紫色"], ["blue","Blue","파랑","青","蓝色"],
  ["green","Green","초록","緑","绿色"], ["gray","Gray","회색","グレー","灰色"],
  ["silver","Silver","은색","シルバー","银色"], ["white","White","흰색","白","白色"],
];
const garmentColors = colors.filter(([id]) => !["blond","auburn"].includes(id)).concat([
  ["navy","Navy","남색","ネイビー","藏青色"], ["beige","Beige","베이지","ベージュ","米色"],
]);
const sleeves = [
  ["sleeveless","Sleeveless","민소매","袖なし","无袖"], ["short","Short sleeves","반소매","半袖","短袖"],
  ["elbow","Elbow-length sleeves","팔꿈치 길이","肘丈の袖","五分袖"],
  ["three-quarter","Three-quarter sleeves","칠부 소매","七分袖","七分袖"], ["long","Long sleeves","긴소매","長袖","长袖"],
];
const materials = [
  ["cotton","Cotton","면","綿","棉"], ["denim","Denim","데님","デニム","牛仔布"],
  ["leather","Leather","가죽","レザー","皮革"], ["wool","Wool","울","ウール","羊毛"],
  ["knit","Knit","니트","ニット","针织"], ["linen","Linen","리넨","リネン","亚麻"],
  ["silk","Silk","실크","シルク","丝质"], ["fleece","Fleece","플리스","フリース","抓绒"],
  ["nylon","Nylon","나일론","ナイロン","尼龙"],
];

export const SWAP_FIELDS = [
  field(["person","Person","인물","人物","人物"], [
    ["person","Person","인물","人物","人物"], ["woman","Woman","여성","女性","女性"], ["man","Man","남성","男性","男性"],
  ]),
  field(["age","Age group","나이대","年齢層","年龄段"], [
    ["child","Child","어린이","子ども","儿童"], ["teen","Teenager","청소년","十代","青少年"],
    ["young","Young adult","청년","若年成人","青年"], ["adult","Adult","성인","成人","成年人"],
    ["middle","Middle-aged","중년","中年","中年"], ["older","Older adult","노년","高齢","老年"],
  ]),
  field(["role","Role","역할","役割","角色"], [
    ["main","Main character","주인공","主人公","主角"], ["companion","Companion","동행인","同行者","同行者"],
    ["student","Student","학생","学生","学生"], ["teacher","Teacher","교사","教師","教师"],
    ["staff","Staff member","직원","スタッフ","工作人员"], ["customer","Customer","손님","客","顾客"],
    ["host","Host","진행자","司会者","主持人"], ["presenter","Presenter","발표자","発表者","演讲者"],
    ["performer","Performer","공연자","出演者","表演者"], ["guest","Guest","초대 손님","ゲスト","嘉宾"],
    ["participant","Participant","참가자","参加者","参与者"], ["spectator","Spectator","관객","観客","观众"],
    ["passerby","Passerby","행인","通行人","路人"],
  ]),
  field(["x","Horizontal position","가로 위치","左右の位置","水平位置"], [
    ["farLeft","Near the left edge","왼쪽 가장자리 근처","左端付近","靠近左边缘"],
    ["left","Left side","화면 왼쪽","画面左側","画面左侧"], ["slightLeft","Just left of center","중앙보다 약간 왼쪽","中央より少し左","中心稍偏左"],
    ["center","Horizontally centered","가로 중앙","左右中央","水平居中"], ["slightRight","Just right of center","중앙보다 약간 오른쪽","中央より少し右","中心稍偏右"],
    ["right","Right side","화면 오른쪽","画面右側","画面右侧"], ["farRight","Near the right edge","오른쪽 가장자리 근처","右端付近","靠近右边缘"],
  ]),
  field(["y","Vertical position","세로 위치","上下の位置","垂直位置"], [
    ["top","Near the top edge","위쪽 가장자리 근처","上端付近","靠近上边缘"], ["upper","Upper half","화면 위쪽","画面上側","画面上方"],
    ["slightUp","Just above center","중앙보다 약간 위","中央より少し上","中心稍偏上"], ["center","Vertically centered","세로 중앙","上下中央","垂直居中"],
    ["slightDown","Just below center","중앙보다 약간 아래","中央より少し下","中心稍偏下"], ["lower","Lower half","화면 아래쪽","画面下側","画面下方"],
    ["bottom","Near the bottom edge","아래쪽 가장자리 근처","下端付近","靠近下边缘"],
  ]),
  field(["depth","Depth","앞뒤 위치","奥行き","前后位置"], [
    ["front","Foreground","앞쪽","前景","前景"], ["middle","Middle ground","중간 거리","中景","中景"],
    ["back","Background","뒤쪽","背景","背景"],
  ]),
  field(["order","Position among people","사람 사이 순서","人物の並び順","人物排列顺序"], [
    ["left1","Leftmost","맨 왼쪽 인물","一番左の人物","最左边的人"], ["left2","Second from the left","왼쪽에서 두 번째","左から二番目","左起第二位"],
    ["left3","Third from the left","왼쪽에서 세 번째","左から三番目","左起第三位"], ["left4","Fourth from the left","왼쪽에서 네 번째","左から四番目","左起第四位"],
    ["right1","Rightmost","맨 오른쪽 인물","一番右の人物","最右边的人"], ["right2","Second from the right","오른쪽에서 두 번째","右から二番目","右起第二位"],
    ["right3","Third from the right","오른쪽에서 세 번째","右から三番目","右起第三位"], ["right4","Fourth from the right","오른쪽에서 네 번째","右から四番目","右起第四位"],
  ]),
  field(["pose","Pose","자세","姿勢","姿势"], [
    ["standing","Standing","서 있는","立っている","站立"], ["seated","Sitting","앉아 있는","座っている","坐着"],
    ["kneeling","Kneeling","무릎 꿇은","ひざまずいている","跪着"], ["oneKnee","On one knee","한쪽 무릎을 꿇은","片膝をついている","单膝跪地"],
    ["crouching","Crouching","몸을 웅크린","身をかがめている","蹲伏"], ["squatting","Squatting","쪼그려 앉은","しゃがんでいる","蹲坐"],
    ["lying","Lying down","누워 있는","横になっている","躺着"], ["supine","Lying on their back","바로 누운","あおむけ","仰卧"],
    ["prone","Lying face down","엎드린","うつぶせ","俯卧"], ["side","Lying on their side","옆으로 누운","横向きに寝ている","侧卧"],
    ["leaning","Leaning against something","기대어 있는","寄りかかっている","倚靠"], ["forward","Leaning forward","앞으로 기울인","前かがみ","向前倾"],
    ["crossLegged","Sitting cross-legged","책상다리로 앉은","あぐらをかいている","盘腿坐着"],
    ["reclining","Reclining","비스듬히 누운","もたれかかっている","斜躺"], ["bending","Bending down","허리를 숙인","腰を曲げている","弯腰"],
    ["allFours","On hands and knees","양손과 무릎을 짚은","四つんばい","手膝着地"], ["armsCrossed","Arms crossed","팔짱을 낀","腕組み","双臂交叉"],
  ]),
  field(["support","Surface or nearby feature","바닥·가구·주변 위치","床・家具・周囲の目印","地面、家具或附近标志"], [
    ["floor","Floor","바닥","床","地板"], ["ground","Ground","땅","地面","地面"], ["bed","Bed","침대","ベッド","床"],
    ["mat","Mat","매트","マット","垫子"], ["grass","Grass","잔디","芝生","草地"], ["beach","Sand","모래","砂地","沙地"],
    ["chair","Chair","의자","椅子","椅子"], ["bench","Bench","벤치","ベンチ","长椅"], ["sofa","Sofa","소파","ソファ","沙发"],
    ["stool","Stool","스툴","スツール","凳子"], ["stairs","Steps","계단","階段","台阶"], ["platform","Platform","단상","壇上","平台"],
    ["wall","Wall","벽","壁","墙"], ["railing","Railing","난간","手すり","栏杆"], ["post","Pillar","기둥","柱","柱子"],
    ["table","Table","테이블","テーブル","桌子"], ["desk","Desk","책상","机","书桌"], ["counter","Counter","카운터","カウンター","柜台"],
    ["doorway","Doorway","출입구","出入口","门口"], ["window","Window","창문","窓","窗户"],
    ["vehicle","Inside a vehicle","차량 안","車内","车内"], ["vehicleSide","Beside a vehicle","차량 옆","車両の横","车辆旁边"],
    ["tree","Tree","나무","木","树"],
  ]),
  field(["action","Action","행동","動作","动作"], [
    ["walking","Walking","걷는","歩いている","走路"], ["running","Running","뛰는","走っている","跑步"],
    ["speaking","Speaking","말하는","話している","说话"], ["listening","Listening","듣고 있는","聞いている","倾听"],
    ["facing","Facing the camera","카메라를 향한","カメラを向いている","面向镜头"],
    ["away","Facing away","등을 보이는","背を向けている","背对镜头"], ["profile","In profile","옆모습인","横向き","侧身"],
    ["turning","Looking back","돌아보는","振り向いている","回头看"], ["dancing","Dancing","춤추는","踊っている","跳舞"],
    ["waving","Waving","손을 흔드는","手を振っている","挥手"], ["reading","Reading","읽는","読んでいる","阅读"],
    ["writing","Writing","쓰는","書いている","书写"], ["pointing","Pointing","가리키는","指さしている","指向"],
    ["reaching","Reaching out","손을 뻗는","手を伸ばしている","伸手"], ["holding","Holding something","물건을 들고 있는","物を持っている","拿着物品"],
  ]),
  field(["hairLength","Hair length","머리 길이","髪の長さ","头发长度"], [
    ["cropped","Close-cropped","아주 짧은 머리","ごく短い","寸头"], ["short","Short","짧은 머리","短い","短发"],
    ["chin","Chin-length","턱 길이","あごまで","齐下巴"], ["shoulder","Shoulder-length","어깨 길이","肩まで","齐肩"],
    ["long","Long","긴 머리","長い","长发"],
  ]),
  field(["hairTexture","Hair texture or perm","머릿결·펌","髪質・パーマ","发质或烫发"], [
    ["straight","Straight","생머리","ストレート","直发"], ["wavy","Wavy","웨이브","ウェーブ","波浪发"],
    ["curly","Curly","곱슬","カーリー","卷发"], ["coily","Tightly curled","촘촘한 곱슬","細かいカール","小卷发"],
    ["perm","Perm","펌","パーマ","烫发"],
  ]),
  field(["hairStyle","Hairstyle","머리 스타일","髪型","发型"], [
    ["loose","Worn loose","풀어 내린 머리","下ろした髪","披发"], ["ponytail","Ponytail","포니테일","ポニーテール","马尾"],
    ["updo","Hair worn up","올림머리","アップヘア","盘起的头发"], ["bun","Bun","번 헤어","お団子","发髻"],
    ["braided","Braided hair","땋은 머리","編み込み","编发"],
    ["fringe","Bangs","앞머리","前髪あり","刘海"], ["bob","Bob cut","보브컷","ボブ","波波头"],
  ]),
  field(["hairColor","Hair color","머리색","髪の色","发色"], colors),
  field(["hairColor2","Second hair color","두 번째 머리색","2つ目の髪色","第二种发色"], colors),
  field(["colorMode","Color relationship","두 색의 관계","2色の関係","两种颜色的关系"], [
    ["either","Either color","둘 중 하나","いずれかの色","两者之一"], ["blend","Both colors together","두 색이 함께 보임","両方の色が見える","同时含有两种颜色"],
  ]),
  field(["top","Top","상의","トップス","上衣"], [
    ["tshirt","T-shirt","티셔츠","Tシャツ","T恤"], ["shirt","Shirt","셔츠","シャツ","衬衫"],
    ["buttonUp","Button-up shirt","단추 셔츠","前ボタンのシャツ","纽扣衬衫"],
    ["polo","Polo shirt","폴로 셔츠","ポロシャツ","翻领衫"], ["blouse","Blouse","블라우스","ブラウス","女式衬衫"],
    ["sweater","Sweater","스웨터","セーター","毛衣"], ["sweatshirt","Sweatshirt","맨투맨","スウェット","卫衣"],
    ["hoodie","Hoodie","후드티","パーカー","连帽衫"], ["tank","Tank top","탱크톱","タンクトップ","背心"],
  ]),
  field(["topSleeves","Top sleeves","상의 소매","トップスの袖","上衣袖长"], sleeves),
  field(["topMaterial","Top material","상의 소재","トップスの素材","上衣材质"], materials),
  field(["topColor","Top color","상의 색상","トップスの色","上衣颜色"], garmentColors),
  field(["outer","Outer layer","겉옷","アウター","外套"], [
    ["jacket","Jacket","재킷","ジャケット","夹克"], ["coat","Coat","코트","コート","大衣"],
    ["blazer","Blazer","블레이저","ブレザー","西装外套"], ["cardigan","Cardigan","카디건","カーディガン","开衫"],
    ["vest","Vest","조끼","ベスト","马甲"], ["parka","Parka","파카","パーカコート","派克大衣"],
    ["windbreaker","Windbreaker","바람막이","ウインドブレーカー","防风衣"],
  ]),
  field(["outerSleeves","Outer layer sleeves","겉옷 소매","アウターの袖","外套袖长"], sleeves),
  field(["outerMaterial","Outer layer material","겉옷 소재","アウターの素材","外套材质"], materials),
  field(["outerColor","Outer layer color","겉옷 색상","アウターの色","外套颜色"], garmentColors),
  field(["bottom","Lower-body clothing","하의","ボトムス","下装"], [
    ["trousers","Trousers","바지","パンツ","长裤"], ["jeans","Jeans","청바지","ジーンズ","牛仔裤"],
    ["shorts","Shorts","반바지","ショートパンツ","短裤"], ["skirt","Skirt","치마","スカート","半身裙"],
    ["joggers","Joggers","조거 팬츠","ジョガーパンツ","束脚裤"], ["leggings","Leggings","레깅스","レギンス","紧身裤"],
    ["cargo","Cargo pants","카고 바지","カーゴパンツ","工装裤"], ["sweatpants","Sweatpants","트레이닝 바지","スウェットパンツ","运动裤"],
  ]),
  field(["bottomMaterial","Lower-body clothing material","하의 소재","ボトムスの素材","下装材质"], materials),
  field(["bottomColor","Lower-body clothing color","하의 색상","ボトムスの色","下装颜色"], garmentColors),
];

export function swapLabel(item, locale = "en") {
  const lang = String(locale).toLowerCase().split(/[-_]/)[0];
  return item?.label?.[lang] || item?.label?.en || "";
}
