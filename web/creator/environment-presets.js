// Offline source catalogue. Descriptions are English prompt prose; labels are
// translated at render time. Time, era and setting are searchable tags, never
// compatibility gates or instructions to add another sound.
export const ENVIRONMENT_GROUPS = [
  { id: "wind", label: "Wind and air", count: 24 },
  { id: "precipitation", label: "Rain, snow and hail", count: 24 },
  { id: "storms", label: "Thunderstorms and typhoons", count: 20 },
  { id: "water", label: "Water, coasts and ice", count: 24 },
  { id: "disasters", label: "Disasters, geology and fire", count: 24 },
  { id: "vegetation", label: "Landscapes and vegetation", count: 20 },
  { id: "birds", label: "Birds", count: 30 },
  { id: "insects", label: "Insects and amphibians", count: 20 },
  { id: "animals", label: "Animals", count: 30 },
  { id: "rural", label: "Farms and countryside", count: 16 },
  { id: "city", label: "Cities, crowds and public places", count: 24 },
  { id: "indoors", label: "Everyday interiors", count: 18 },
  { id: "industry", label: "Industry and energy", count: 20 },
  { id: "transport", label: "Transport and harbors", count: 22 },
  { id: "history", label: "Historical daily life", count: 22 },
  { id: "conflict", label: "Distant conflict and military camps", count: 16 },
  { id: "future", label: "Future habitats and equipment", count: 24 },
  { id: "cinematic", label: "Cinematic space and alien worlds", count: 22 },
];

// Search-only synonyms are never displayed or compiled into a prompt. Keeping
// them beside the catalogue lets Korean/Japanese/Chinese time and era queries
// find a source even when that word is absent from its short translated label.
export const ENVIRONMENT_SEARCH_ALIASES = {
  day: "낮 주간 昼 日中 白天 日间", daytime: "낮 주간 昼 日中 白天 日间",
  dawn: "새벽 동틀녘 夜明け 明け方 黎明 拂晓", morning: "아침 朝 早晨 上午",
  dusk: "황혼 해질녘 저녁 夕暮れ 夕方 黄昏 傍晚", night: "밤 야간 夜 夜間 夜晚 夜间",
  spring: "봄 春 春季", summer: "여름 夏 夏季", autumn: "가을 秋 秋季", winter: "겨울 冬 冬季",
  seasonal: "계절 季節 季节", history: "역사 옛날 과거 歴史 昔 历史 过去",
  ancient: "고대 古代", medieval: "중세 中世 中世纪", victorian: "빅토리아 시대 ヴィクトリア朝 维多利亚时代",
  western: "서부 개척시대 西部開拓 西部拓荒", industrial: "산업 工業 産業 工业", era: "시대 時代 时代",
  modern: "현대 現代 现代", future: "미래 SF 未来 科幻", realistic: "현실적 사실적 リアル 現実的 写实 真实",
  cinematic: "영화적 시네마틱 映画的 电影感 电影式", space: "우주 宇宙 太空", alien: "외계 異星 外星",
  planet: "행성 惑星 行星", polar: "극지 極地 极地", arctic: "북극 北極 北极",
  tropical: "열대 熱帯 热带", asian: "아시아 동양 アジア 東洋 亚洲 东方",
  disaster: "재난 재해 災害 灾难 灾害", aftermath: "잔해 재난후 事後 災害後 灾后 余波",
  earthquake: "지진 地震", flood: "홍수 침수 洪水 浸水", tsunami: "쓰나미 해일 津波 海啸",
  wildfire: "산불 森林火災 山火 林火", volcano: "화산 火山", geothermal: "지열 地熱 地热",
  fire: "불 화재 火 火災 火灾", emergency: "비상 긴급 緊急 非常 应急 紧急",
  storm: "폭풍 暴風 嵐 风暴", cyclone: "사이클론 태풍 サイクロン 台風 气旋 台风",
  severe: "격렬한 심한 激しい 猛烈", weather: "날씨 기상 天気 気象 天气 气象",
  rain: "비 雨 下雨", wind: "바람 風 风",
  nature: "자연 自然", forest: "숲 森 林", grassland: "초원 草原", savanna: "사바나 サバンナ 稀树草原",
  desert: "사막 砂漠 沙漠", mountain: "산 산악 山 山岳 山地", moor: "황야 荒野 荒原",
  wetland: "습지 湿地", pond: "연못 池 池塘", river: "강 川 河流", cave: "동굴 洞窟 洞穴",
  ocean: "바다 海 大洋 海洋", coast: "해안 海岸", coastal: "해안 沿岸 海岸", harbor: "항구 港 港口",
  underwater: "수중 水中 水下", underground: "지하 地下", indoors: "실내 室内",
  home: "집 가정 家 家庭", rural: "시골 농촌 田舎 農村 乡村 农村", camp: "야영 캠프 野営 キャンプ 营地",
  city: "도시 都市 城市", town: "마을 町 城镇", urban: "도시 都市 城市", public: "공공 公共",
  sport: "스포츠 경기 スポーツ 运动 赛场", ship: "배 선박 船 船舶", war: "전쟁 戦争 战争",
  helmet: "헬멧 ヘルメット 头盔", radio: "무전 통신 無線 通信 无线电 通讯",
  contact: "접촉 진동 接触 振動 接触 振动",
};

const catalogue = {
wind: `
breeze|Gentle open-air breeze|a light breeze moving steadily through open air|day daytime nature
gusts|Uneven wind gusts|uneven gusts of wind swelling and falling|weather
gale|Open-country gale|a broad rushing gale sweeping across open country|storm
ridge|Mountain ridge wind|exposed mountain wind whistling across a rocky ridge|mountain
valley|Valley wind|wind flowing along a wide valley with a low hollow rush|mountain
desert|Desert wind|dry wind carrying fine sand across bare desert ground|desert
dunes|Wind over dunes|grainy sand skimming and hissing over dune crests|desert
tundra|Tundra wind|cold unbroken wind sweeping over open tundra|arctic winter
polar|Polar wind|a high thin polar wind over a frozen plain|arctic
sea|Sea breeze|a smooth salty breeze moving in from open water|coast day
cliff|Coastal cliff wind|strong wind curling around an exposed sea cliff|coast
courtyard|Courtyard drafts|shifting drafts circulating around a sheltered courtyard|town
alley|Alley wind|wind funneling and whistling through a narrow alley|city
window|Wind at a window|wind brushing and softly whistling around a window frame|indoors
cracks|Wind through cracks|thin wind whistles passing through small gaps and cracks|indoors
doorway|Draft through a doorway|a hollow draft flowing through an open doorway|indoors
chimney|Chimney wind|wind moaning softly through a chimney flue|indoors history
wire|Wind through wires|a taut singing wind resonance along overhead wires|city
masts|Wind through rigging|wind humming and whistling through tall ship rigging|ship history
vent|Air through a vent|a steady soft rush of air through a ventilation opening|indoors
tent|Wind against canvas|wind pressing and softly fluttering loose tent canvas|camp
flag|Flags in the wind|cloth flags flapping irregularly in a steady wind|city history
fence|Wind along a fence|wind whistling between fence slats with occasional wooden creaks|rural
roof|Wind over roof tiles|wind rushing over roof tiles with faint loose-tile chatter|town`,
precipitation: `
drizzle|Fine drizzle|fine drizzle making a delicate continuous patter|rain day
rain|Steady rain|steady rainfall pattering evenly over the surroundings|rain
downpour|Heavy downpour|dense sheets of rain producing a full continuous wash|rain storm
shower|Passing rain shower|a passing shower with softly changing rainfall density|rain
leaves|Rain on leaves|raindrops ticking and pattering across broad leaves|forest
grass|Rain on grass|soft rain whispering into dense grass|nature
soil|Rain on bare soil|rain tapping onto damp bare earth|nature
puddles|Rain in puddles|raindrops making overlapping small splashes in shallow puddles|city nature
glass|Rain on glass|rain tapping and streaming down a glass pane|indoors
tin|Rain on a tin roof|rain making crisp irregular taps on a corrugated metal roof|rural
tiles|Rain on roof tiles|rain pattering over ceramic roof tiles|town history
canvas|Rain on canvas|rain drumming softly against stretched tent canvas|camp
car|Rain on a parked car|rain tapping a parked car roof and windows|modern
umbrella|Rain on an umbrella|close rain taps against umbrella fabric|city
gutter|Rainwater in gutters|rainwater trickling and rushing along roof gutters|town
eaves|Drops from eaves|water drops falling irregularly from roof eaves|rain aftermath
spray|Wind-driven rain spray|wind-driven rain spraying and hissing across exposed surfaces|storm
sleet|Sleet|fine sleet ticking against the ground and nearby surfaces|winter
hail|Hailstones|hailstones clattering and bouncing across hard ground|storm
hailroof|Hail on a metal roof|hail rattling sharply across a metal roof|storm
snow|Falling snow on clothing|very faint snow-grain ticks against nearby fabric|winter
blowingsnow|Blowing snow|loose snow grains hissing across a frozen surface|winter wind
freezingrain|Freezing rain|fine freezing rain making brittle ticks against icy surfaces|winter
melting|Thawing snow drips|meltwater dripping intermittently from thawing snow and ice|spring winter`,
storms: `
distant|Distant rolling thunder|long low thunder rolling beyond the horizon|storm
overhead|Overhead thunder|broad overhead thunder spreading into a long rolling decay|storm
cracks|Sharp thunder cracks|intermittent sharp thunder cracks followed by rough low rumbles|storm
summer|Summer thunderstorm|a sustained summer thunderstorm with rain and scattered thunder|summer day
supercell|Rotating storm ambience|a broad storm roar under dense rain and distant thunder|severe weather
tropical|Tropical thunderstorm|dense tropical rain with deep recurring thunder|tropical
monsoon|Monsoon storm|persistent monsoon rain and broad wet gusts|tropical seasonal
typhoon|Typhoon wind field|a sustained typhoon roar with forceful shifting gusts|tropical cyclone
typhoonrain|Typhoon rain bands|dense wind-driven typhoon rain swelling in long bands|tropical cyclone
hurricane|Hurricane coastal roar|a broad hurricane wind roar over an exposed coast|coastal cyclone
cyclone|Cyclone over open land|violent cyclonic wind rushing across exposed open land|cyclone
tornado|Tornado in the distance|a distant low continuous tornado roar|severe weather
waterspout|Waterspout offshore|an offshore storm vortex roaring over open water|coast
duststorm|Dust storm|dense dusty wind hissing and roaring through the landscape|desert
sandstorm|Sandstorm|windblown sand striking exposed surfaces in a sustained hiss|desert
blizzard|Blizzard|a dense blizzard with howling wind and skittering snow|winter
whiteout|Polar whiteout|steady polar storm wind with fine snow scraping across ice|polar winter
mountain|Mountain storm|gusting mountain storm wind and distant rolling thunder|mountain
atsea|Storm at sea|storm wind and heavy waves merging into a sustained ocean roar|ocean
aftermath|Storm moving away|a receding storm with scattered rain and increasingly distant thunder|aftermath`,
water: `
shore|Gentle shoreline waves|small waves lapping rhythmically along a calm shore|coast day
surf|Breaking surf|ocean surf breaking and drawing back over the shore|coast
rocksurf|Rocky coast surf|waves striking coastal rocks and draining through crevices|coast
pebbles|Waves over pebbles|small waves drawing loose pebbles back with a granular rattle|coast
openocean|Open ocean swell|deep ocean swells rising and subsiding around the listening point|ocean
harbor|Harbor water|sheltered harbor water lapping against pilings and hulls|harbor
lake|Lake shore|small lake waves lapping quietly along the bank|nature
pond|Quiet pond ripples|faint water ripples brushing reeds along a pond edge|nature
stream|Small stream|a small stream burbling over shallow stones|nature day
brook|Woodland brook|a shaded brook running continuously over uneven rocks|forest
river|Broad river|a broad river flowing with a low smooth rush|nature
rapids|River rapids|whitewater rushing and churning over broken river stones|nature
falls|Waterfall|a continuous waterfall roar with a fine spray hiss|nature
fountain|Stone fountain|water spilling and splashing through a stone fountain|city history
canal|Canal water|slow canal water sloshing against masonry banks|city history
drain|Storm drain flow|rainwater swirling and gurgling into a storm drain|city
sewer|Underground water channel|water rushing through a hollow underground channel|underground
drips|Cave water drips|scattered water drops falling into shallow underground pools|cave
underwater|Underwater bubbles|submerged water movement with soft rising bubbles|underwater
icecreak|Lake ice creaks|long low creaks traveling through frozen lake ice|winter
iceticks|Ice settling|brittle ice ticks and small settling cracks|winter
glacier|Glacier creaks|deep glacial ice groaning with widely spaced distant cracks|polar
calving|Distant glacier calving|distant glacial cracking and a broad water impact rumble|polar
slush|Slush against a shore|water and loose ice softly grinding along a frozen shore|winter`,
disasters: `
tremor|Earth tremor|a sustained low ground tremor with faint surrounding structural vibration|earthquake
quake|Earthquake ambience|rolling ground rumble and widespread building vibration|earthquake disaster
aftershocks|Distant aftershocks|intermittent low aftershock rumbles under an unsettled environment|earthquake
debris|Settling rubble|loose rubble shifting and settling intermittently in a damaged area|aftermath
collapse|Distant structural collapse|distant prolonged structural rumbles and drifting debris noise|disaster
landslide|Landslide in the distance|a distant rolling landslide with granular earth and rock noise|mountain
rockfall|Rockfall slope|scattered rocks tumbling and rattling down a distant slope|mountain
avalanche|Distant avalanche|a broad rushing avalanche rumble across a snowy valley|mountain winter
volcano|Volcanic rumble|deep continuous volcanic rumbling beneath the landscape|volcano
eruption|Distant eruption|distant volcanic booming with a sustained ash-laden roar|volcano
lava|Lava flow|dense lava bubbling and crust cracking around a slow flow|volcano
geysers|Geyser field|steam venting and periodic water surges across a geothermal field|geothermal
steam|Geothermal steam|pressurized geothermal steam hissing steadily from rock vents|geothermal
smallfire|Small open fire|a small open fire crackling with occasional dry pops|fire camp
campfire|Campfire bed|a steady campfire crackle with warm low combustion noise|camp night
hearth|Hearth fire|logs crackling and settling in a domestic hearth|indoors history
forestfire|Forest fire|a broad forest fire roar with continuous burning timber crackle|wildfire
grassfire|Grass fire|fast dry combustion crackling across open grassland|wildfire
buildingfire|Building fire|a sustained large fire roar with distant timber and debris creaks|urban disaster
embers|Smoldering aftermath|smoldering embers and scattered small debris crackles|aftermath
flood|Floodwater|fast floodwater rushing and carrying loose debris|flood disaster
tsunami|Coastal inundation|a broad advancing surge of water roaring through a coastal area|tsunami disaster
alarm|Distant disaster sirens|distant public warning sirens sounding across the environment|modern emergency
rescue|Rescue operations in the distance|distant rescue vehicles and indistinct emergency activity|aftermath modern`,
vegetation: `
leaves|Leaf canopy rustle|leafy branches rustling gently across a broad tree canopy|forest day
pine|Pine needle hush|wind whispering through dense pine needles|forest
birch|Birch leaves|thin birch leaves trembling with a light papery rustle|forest
palms|Palm fronds|broad palm fronds brushing and rustling overhead|tropical
bamboo|Bamboo grove|bamboo stems creaking softly while narrow leaves rustle|forest asian
reeds|Reed bed|dense reeds brushing together in a steady breeze|wetland
grass|Tall grass|long grass swishing in shallow waves|grassland
wheat|Wheat field|dry wheat heads rustling softly across a field|rural summer day
corn|Corn field|broad dry corn leaves scraping and rustling together|rural autumn
dryleaves|Dry leaves moving|loose dry leaves scraping and skittering over the ground|autumn
branches|Old tree branches|old branches making low intermittent wooden creaks|forest
vines|Rainforest vines|dense wet foliage brushing and shifting in a tropical breeze|tropical
brush|Dry scrub|dry scrub branches rattling lightly in the wind|desert
heather|Moorland vegetation|low heather and coarse grass whispering over open moorland|moor
snowtrees|Snow-laden branches|snow-laden branches creaking with occasional soft snow falls|winter
seedpods|Dry seed pods|dry seed pods making light irregular rattles|rural
kelp|Floating kelp|water softly moving through floating kelp at the shoreline|coast
sand|Loose sand drift|fine loose sand skimming over hard ground|desert
gravel|Windblown gravel grains|small windblown grains ticking across exposed stony ground|mountain
canopyrain|Dripping forest canopy|residual water dripping unevenly through a wet tree canopy|forest rain aftermath`,
birds: `
sparrows|Sparrows|small sparrows chirping in short lively phrases|day daytime urban
robins|Robins|clear robin songs alternating with brief pauses|dawn day forest
blackbirds|Blackbirds|rounded melodic blackbird calls across the surroundings|dawn dusk
thrushes|Song thrushes|repeated song thrush phrases from scattered perches|forest day
finches|Finches|bright finch chirps and short warbling phrases|day
swallows|Swallows|thin swift swallow calls passing overhead|day summer
swifts|Swifts|high swift calls circling above the listening point|city summer day
larks|Skylarks|a sustained skylark song high over open fields|day rural
nightingales|Nightingales|rich nightingale phrases separated by quiet gaps|night dusk
cuckoos|Cuckoos|widely spaced cuckoo calls from wooded distance|forest spring
woodpeckers|Woodpeckers|scattered woodpecker drumming and sharp woodland calls|forest day
crows|Crows|rough crow caws exchanged across the surroundings|day urban
ravens|Ravens|deep hollow raven croaks from scattered perches|mountain
magpies|Magpies|dry chattering magpie calls|day
pigeons|Pigeons|soft pigeon coos mixed with faint wing rustles|city day
doves|Doves|gentle repeating dove coos|rural day
gulls|Seagulls|gull cries drifting across the coast|coast day
terns|Terns|sharp tern calls over open coastal water|coast day
ducks|Ducks|scattered duck calls around sheltered water|pond day
geese|Geese|nasal goose calls from a loose waterfowl flock|wetland
cranes|Cranes|resonant crane calls carrying across an open wetland|wetland
herons|Herons|occasional hoarse heron calls above still water|wetland dusk
owls|Owls|spaced owl hoots across a dark wooded area|night forest
barnowls|Barn owls|occasional thin barn owl screeches in the distance|night rural
eagles|Eagles|widely spaced high eagle calls over open terrain|mountain day
hawks|Hawks|sharp hawk calls carrying above the landscape|day
parrots|Parrots|colorful overlapping parrot calls from a tropical canopy|tropical day
hornbills|Hornbills|hollow hornbill calls across dense tropical forest|tropical
penguins|Penguin colony|rasping penguin calls across a crowded coastal colony|polar
dawnchorus|Dawn bird chorus|a layered dawn chorus of small birds across nearby trees|dawn morning forest`,
insects: `
crickets|Field crickets|steady field cricket chirps from low vegetation|night summer
treecrickets|Tree crickets|fine continuous tree cricket trills from leafy cover|night
katydids|Katydids|dry repeating katydid calls across shrubs|night tropical
cicadas|Summer cicadas|a broad buzzing cicada chorus from sunlit trees|day daytime summer
eveningcicadas|Evening cicadas|scattered rasping cicada calls as evening approaches|dusk summer
bees|Honeybees|a soft irregular hum of honeybees around flowers|day spring
beehive|Beehive|a dense steady colony hum around a beehive|day rural
bumblebees|Bumblebees|low bumblebee buzzing drifting between nearby flowers|day
flies|Flies|scattered small fly buzzes in the surrounding air|day
mosquitoes|Mosquitoes|thin mosquito whining close to the listening point|night wetland
midges|Midge swarm|a fine high hum from a small swarm of midges|wetland dusk
locusts|Locust swarm|a broad dry buzzing and rattling insect swarm|day disaster
beetles|Flying beetles|occasional low beetle buzzing in the surrounding air|summer
dragonflies|Dragonfly wings|faint close wing flickers above still water|day pond
frogs|Pond frogs|scattered frog croaks around a quiet pond|night wetland
bullfrogs|Bullfrogs|deep spaced bullfrog calls across a marsh|night
treefrogs|Tree frogs|bright repeating tree frog calls in damp foliage|tropical night
toads|Toads|low pulsing toad calls from wet ground|night
springpeepers|Spring peepers|a high overlapping spring peeper chorus|spring dusk
wetlandchorus|Wetland night chorus|a layered chorus of insects and amphibians across a wetland|night summer`,
animals: `
dogs|Dogs in the neighborhood|scattered dog barks from the surrounding neighborhood|urban rural
kennels|Distant dog kennels|intermittent distant barks and low kennel activity|rural
cats|Cats nearby|occasional cat meows and quiet animal movement nearby|urban
horses|Stable horses|horses breathing and shifting quietly inside a stable|rural history
cattle|Cattle|spaced cattle lowing across an open pasture|rural day
sheep|Sheep|soft scattered sheep bleats across a flock|rural day
goats|Goats|short nasal goat calls around a rocky enclosure|rural
pigs|Pigs|quiet pig grunts and snuffling inside a pen|rural
chickens|Farmyard chickens|chickens clucking and rustling around a farmyard|rural day
roosters|Roosters|occasional rooster calls across a farm settlement|dawn rural
donkeys|Donkeys|widely spaced donkey brays in a rural settlement|history rural
camels|Camels|low camel grumbles around a resting herd|desert history
deer|Deer calls|occasional deer calls carrying through open woodland|forest
elk|Elk bugles|long resonant elk bugles across a distant valley|autumn
wolves|Wolves|spaced wolf howls answered across a distant landscape|night forest
foxes|Foxes|occasional sharp fox calls from the surrounding countryside|night
bears|Bears|low bear grunts and heavy breathing from a nearby animal group|forest
lions|Lions|deep lion calls carrying across open savanna|savanna dusk
hyenas|Hyenas|scattered whooping hyena calls across the plain|savanna night
elephants|Elephants|low elephant rumbles and occasional distant trumpet calls|savanna
monkeys|Monkeys|scattered monkey calls and chattering from tree cover|tropical day
apes|Great apes|deep ape calls carrying through dense forest|tropical
bats|Bats|faint wing flickers and audible bat social squeaks|night cave
seals|Seal colony|low seal barks and grunts along a coastal colony|coast
sealions|Sea lions|resonant sea lion barks around a rocky shore|coast
whales|Whales underwater|long low whale calls traveling through surrounding water|underwater
dolphins|Dolphins underwater|scattered dolphin clicks and high whistles underwater|underwater
otters|Otters|small otter squeaks and splashes around a riverbank|river
wildboar|Wild boar|low wild boar grunts and rooting rustles in undergrowth|forest
reindeer|Reindeer herd|soft herd grunts with faint hoof and antler clicks|arctic rural`,
rural: `
farm|Quiet farmyard|a quiet farmyard bed of distant animals and light daily activity|day
bells|Pasture bells|small livestock bells ringing irregularly across a pasture|day history
windmill|Wooden windmill|a wooden windmill creaking in slow repeating rotations|history
watermill|Rural water wheel|a water wheel turning with wet wooden creaks and splashes|history
irrigation|Irrigation channel|water trickling through narrow agricultural irrigation channels|day
pump|Farm water pump|a small agricultural pump chugging steadily|modern
tractor|Distant tractor|a tractor engine working steadily across a distant field|modern day
harvest|Harvest machinery|low continuous harvest machinery noise across open fields|modern autumn
greenhouse|Greenhouse fans|small ventilation fans humming inside a greenhouse|modern
barn|Barn room tone|a quiet barn bed of timber creaks and distant livestock|history
dairy|Dairy equipment|steady dairy pumps and soft mechanical washing noise|modern
grain|Grain dryer|a grain dryer fan running with a broad even hum|modern
orchard|Orchard workers in the distance|faint indistinct rural work activity across an orchard|day
well|Village well|water and low indistinct activity around a village well|history
bee|Apiary ambience|a broad soft bee colony hum across a small apiary|day
rice|Rice paddy water|shallow irrigation water trickling through a rice paddy|asian day`,
city: `
street|City street bed|diffuse city traffic and indistinct street activity|modern day
avenue|Busy avenue|dense roadway noise and broad distant city activity|modern day
residential|Residential neighborhood|light distant traffic and sparse neighborhood activity|modern
alley|Quiet urban alley|subdued distant city noise within a sheltered alley|modern
square|Town square|a diffuse bed of people moving and talking indistinctly across a square|day
market|Open-air market|layered market bustle and indistinct overlapping voices|day
cafe|Cafe crowd|soft overlapping cafe conversation and occasional crockery sounds|indoors day
restaurant|Restaurant crowd|a broad bed of indistinct dining conversation and tableware|indoors
library|Library atmosphere|very quiet room tone with occasional distant page rustles|indoors
school|Schoolyard in the distance|a broad distant schoolyard murmur without distinct words|day
playground|Playground in the distance|indistinct playground activity carrying from a distance|day
stadium|Stadium crowd|a large diffuse stadium crowd murmur with occasional swells|sport
concourse|Public concourse|a broad public concourse bed of indistinct voices and movement|indoors
mall|Shopping mall|diffuse shopping mall conversation and ventilation noise|indoors modern
hospital|Hospital corridor|quiet hospital ventilation with subdued distant activity|indoors modern
office|Office floor|soft indistinct office chatter over an even equipment hum|indoors modern
rooftop|City rooftop|distant traffic forming a broad urban wash below a rooftop|modern
construction|Construction district in the distance|distant sustained construction machinery and work-site rumble|modern day
park|Urban park|subdued surrounding city noise across a sheltered public park|modern day
nightlife|Nightlife street crowd|a loose crowd murmur and distant urban activity after dark|night modern
queue|Queue of people|quiet overlapping conversation from people waiting nearby|public
festival|Festival crowd|a broad lively festival crowd bed without distinct speech or music|day
emptycity|Empty city at night|a sparse distant city hum with isolated traffic passages|night modern
evacuation|Evacuation crowd in the distance|an unsettled distant crowd murmur and diffuse emergency activity|disaster`,
indoors: `
roomtone|Quiet room tone|a low even interior room tone with barely audible air movement|indoors
hvac|Building ventilation|steady building ventilation with a soft broadband air hiss|modern
refrigerator|Refrigerator hum|a refrigerator motor humming softly with faint cabinet resonance|home modern
freezer|Freezer room|a low refrigeration hum across a cold storage room|modern
clock|Mechanical clock|a small mechanical clock ticking at an even pace|home history
wallclock|Large wall clock|a hollow evenly spaced wall-clock tick|home
pipes|Water pipes|subdued water movement and occasional settling ticks within pipes|home
heating|Heating radiator|faint radiator ticks and soft heating pipe hiss|winter home
airconditioner|Air conditioner|a small air conditioner humming with a steady airflow wash|modern summer
fan|Electric fan|a rotating electric fan producing a low motor hum and soft air pulses|modern
computer|Computer fans|small computer cooling fans running with a fine even hum|modern
projector|Projector ventilation|a projector cooling fan humming steadily|modern
kitchen|Kitchen appliances|a low kitchen appliance hum with distant sink water|home
laundry|Laundry room|steady washing-machine rotation and soft plumbing noise|modern
workroom|Quiet workroom|subdued equipment hum and distant indistinct work activity|indoors
floorboards|Settling wooden house|occasional gentle timber and floorboard settling creaks|home history
attic|Old attic|quiet roof timber creaks under a faint outdoor air wash|history
basement|Basement equipment|low basement equipment hum with scattered distant pipe ticks|modern`,
industry: `
generator|Diesel generator|a diesel generator chugging steadily with a low mechanical vibration|modern
transformer|Electrical transformer|a steady electrical transformer hum with faint high overtones|modern
turbine|Industrial turbine|a broad sustained turbine whine over a low mechanical rumble|modern
boiler|Boiler room|a boiler room bed of low burners and pressurized pipe hiss|modern
pump|Industrial pump|a heavy industrial pump running in an even mechanical rhythm|modern
compressor|Air compressor|a pressurized air compressor humming with intermittent pressure hiss|modern
factory|Factory floor|layered continuous factory machinery and ventilation noise|modern
conveyor|Conveyor system|a continuous conveyor motor hum and repeating belt rattle|modern
foundry|Foundry furnace|a broad furnace roar with low industrial air movement|modern
steelworks|Steelworks in the distance|distant sustained steelworks rumble and mechanical activity|modern
sawmill|Sawmill in the distance|distant saw machinery producing an uneven continuous industrial wash|rural modern
printshop|Printing machinery|printing machinery running with a steady rolling mechanical rhythm|modern
server|Data center|dense server cooling fans and a steady equipment hum|modern future
windfarm|Wind turbine array|slow repeating wind-turbine blade swishes over a low equipment hum|modern
hydro|Hydroelectric station|a deep turbine hum beneath continuous rushing water|modern
substation|Power substation|a broad electrical hum across outdoor power equipment|modern
oilrig|Offshore platform|low platform machinery rumble with steady ventilation and pipe noise|modern ocean
refinery|Refinery|a distant refinery bed of pumps, burners and pressurized hiss|modern
mine|Mine ventilation|deep mine ventilation and distant machinery rumble|underground modern
construction|Heavy work-site machinery|a broad continuous heavy-machinery bed across a work site|modern day`,
transport: `
traffic|Road traffic|a continuous road-traffic wash with vehicles passing at varied distances|modern
highway|Highway in the distance|a broad even highway roar beyond the immediate surroundings|modern
underpass|Traffic under an overpass|road noise swelling and fading beneath a concrete overpass|modern
tram|Tram network|distant electric tram hum and wheel-on-rail rattle|modern city
train|Distant trains|distant train wheel rumble with long mechanical decays|modern
platform|Railway platform|a railway-platform bed of ventilation and distant train movement|modern
subway|Subway system|low underground train rumble and tunnel ventilation|modern
railcar|Moving train interior|continuous train wheel rhythm and carriage vibration|modern
metrocar|Moving metro interior|metro wheel noise and an even traction-motor hum|modern
bus|Moving bus interior|a steady bus engine rumble with soft interior vibration|modern
car|Moving car interior|a low even engine and tire wash within a moving car|modern
truck|Distant trucks|low truck engines passing at irregular intervals|modern
airport|Airport exterior|distant aircraft engines and broad airport ground-equipment noise|modern
terminal|Airport terminal|terminal ventilation and diffuse traveler activity without distinct words|modern
jet|Airliner cabin|a continuous airliner cabin engine and airflow wash|modern
propeller|Propeller aircraft cabin|a steady propeller-engine drone and cabin vibration|modern
helicopter|Distant helicopter|a distant helicopter rotor wash pulsing across the environment|modern emergency
port|Working harbor|low harbor machinery, distant vessels and sheltered water movement|modern
ship|Ship engine room|a continuous low marine-engine rumble and machinery vibration|modern
deck|Underway ship deck|wind and water wash around an underway vessel|ocean
ferry|Ferry cabin|soft marine-engine vibration and subdued cabin air movement|modern
boat|Small boat on water|a small boat hull creaking over gentle surrounding water|history modern`,
history: `
ancientmarket|Ancient market|indistinct ancient market bustle with baskets and wooden stalls|ancient day
medievalmarket|Medieval market|indistinct medieval market voices and busy wooden-stall activity|medieval day
roman|Roman street|diffuse ancient street activity with carts rolling over stone paving|ancient day
medievalstreet|Medieval street|low indistinct town activity and distant wooden cart wheels|medieval day
village|Preindustrial village|scattered village voices, domestic animals and quiet outdoor work|history day
forge|Blacksmith workshop|a steady forge fire and distant irregular metalworking activity|medieval
workshop|Woodworking workshop|diffuse hand-tool work and quiet timber movement in a workshop|history
pottery|Pottery workshop|subdued wheel rotation and soft clay-work activity|ancient medieval
mill|Stone watermill|a slow water wheel and low wooden mill machinery|medieval
loom|Weaving workshop|wooden handlooms clacking in overlapping steady patterns|history
carts|Horse-drawn traffic|wooden cart wheels rumbling with distant horse traffic|history day
stable|Historical stable|quiet horse breathing, hay rustles and old timber creaks|history
caravan|Resting caravan|resting pack animals and low indistinct caravan activity|desert history
sail|Sailing vessel|wooden ship timbers creaking with taut rigging and surrounding water|history ocean
galley|Ancient galley interior|low wooden hull creaks and surrounding water wash|ancient ocean
castle|Castle courtyard|diffuse courtyard activity with distant animal calls and timber creaks|medieval
monastery|Monastery courtyard|a quiet stone courtyard with faint wind and distant daily activity|medieval
palace|Palace hall atmosphere|a subdued diffuse murmur and distant interior activity in a palace|history
steamworks|Steam-era workshop|steam machinery hissing and turning in a steady mechanical rhythm|industrial era
steamtrain|Steam railway in the distance|a distant steam engine chuffing with wheel rumble|industrial era
gasstreet|Gaslit city street|faint gas-lamp hiss over distant pre-electric city traffic|victorian night
frontier|Frontier settlement|indistinct frontier street activity with wooden wagons and horses|western day`,
conflict: `
artillery|Distant artillery|distant artillery booms spreading into long low rumbles|war modern
bombardment|Distant bombardment|a sustained far-off bombardment bed with overlapping low detonations|war
frontline|Far-off battlefront|a diffuse distant battlefront rumble across the horizon|war
siege|Siege beyond city walls|distant siege activity and low intermittent impacts beyond the walls|medieval war
camp|Military camp|a low indistinct military-camp murmur and distant equipment activity|war
ancientcamp|Ancient army camp|indistinct ancient camp activity and scattered pack-animal calls|ancient war
medievalcamp|Medieval encampment|distant voices, horses and quiet camp activity|medieval war
fleet|Military fleet at anchor|low vessel machinery and diffuse distant fleet activity|modern ocean
airraid|Air-raid sirens|distant air-raid sirens rising and falling over a city|modern war
bunker|Occupied bunker|low ventilation, equipment hum and distant muffled battle rumbles|modern war
trenches|Distant trench-front ambience|wind and far-off shelling across a subdued trench-front environment|history war
burningcity|War-damaged city|distant fires, isolated structural settling and far-off battle rumble|war aftermath
armored|Armored vehicles in the distance|low armored-vehicle engines forming a distant mechanical bed|modern war
marchcamp|Army on a distant road|a diffuse far-off army movement and equipment rattle|history war
naval|Naval battle far offshore|distant low naval detonations beyond surrounding water|war ocean
ceasefire|Ceasefire aftermath|a subdued damaged environment with distant equipment and settling debris|war aftermath`,
future: `
lifesupport|Life-support ventilation|steady life-support airflow and a low equipment hum inside a pressurized habitat|space realistic
airlock|Pressurized airlock ambience|soft pressurized airflow and low airlock equipment vibration|space realistic
bridge|Spacecraft bridge equipment|a quiet steady bed of cockpit electronics and cooling fans|space realistic
corridor|Spacecraft corridor ventilation|even ventilation and faint hull-transmitted machinery in a spacecraft corridor|space realistic
reactor|Reactor compartment|a deep contained reactor-equipment hum with cooling-system vibration|space realistic
fusion|Fusion plant equipment|a stable low power-plant hum and high cooling-system overtones|future
coolant|Coolant circulation|coolant pumps and fluid circulation humming through equipment lines|space realistic
hull|Hull-borne vibration|low structure-borne mechanical vibration traveling through a spacecraft hull|space realistic contact
rotation|Rotating habitat machinery|a slow cyclic machinery hum within a rotating habitat|space realistic
docking|Docked station ambience|subdued station ventilation and distant structure-borne dock equipment|space realistic
hangar|Future hangar|large-hangar ventilation and distant powered-equipment hum|future
server|Future computing bay|dense fine cooling noise and low electronic equipment hum|future
robotics|Robotics facility|a subdued continuous servo and powered-equipment bed|future
maglev|Maglev infrastructure|a low magnetic-transport hum and diffuse passing machinery wash|future
hydroponics|Hydroponic habitat|small water pumps, irrigation trickles and habitat ventilation|space realistic
cryogenic|Cryogenic storage|refrigeration hum and a fine continuous cold-gas hiss|future
medical|Future medical bay|quiet ventilation and subdued medical-equipment hum|future
terraform|Terraforming machinery|distant heavy atmospheric-processing machinery and deep pump vibration|future planet
mining|Offworld mining outpost|low pressurized-outpost machinery and distant conducted mining vibration|space realistic
colony|Pressurized colony interior|a diffuse colony interior bed of airflow and distant equipment|space realistic
suit|Spacesuit life support|close suit ventilation, regulator airflow and body-conducted equipment vibration|space realistic helmet
radio|Open communications channel|a quiet radio channel hiss with occasional nonverbal transmission crackle|space realistic radio
damage|Damaged station ventilation|uneven habitat ventilation and distant damaged machinery resonance|space disaster realistic
backup|Emergency power systems|low emergency-power equipment and uneven circulation fans|space disaster realistic`,
cinematic: `
deep|Deep-space low rumble|a designed low cosmic rumble spreading across an immense imagined space|space cinematic
nebula|Nebula currents|broad airy spectral currents moving through an imagined nebula|space cinematic
stellarwind|Stellar wind|a designed charged-particle wind with a fine shimmering hiss|space cinematic
solarstorm|Solar storm|a designed turbulent stellar roar with crackling electromagnetic texture|space cinematic disaster
blackhole|Black-hole environment|a designed immense gravitational rumble with slow spectral distortion|space cinematic
wormhole|Wormhole atmosphere|a designed hollow spatial rush with unstable low resonances|space cinematic
rift|Dimensional rift|a designed spatial crackle and deep unstable air-like resonance|space cinematic
warpfeld|Warp-field ambience|a designed continuous warp-field vibration with shifting high overtones|space cinematic
hyperspace|Hyperspace passage|a designed sustained spatial rush with a broad low-energy bed|space cinematic
orbitalbattle|Orbital conflict ambience|a designed distant orbital-battle rumble with broad spatial detonations|space cinematic disaster
planetquake|Alien planet tremors|deep geological tremors beneath an unfamiliar planetary surface|alien disaster
alienwind|Alien atmospheric wind|an unfamiliar layered atmospheric wind over an alien landscape|alien
crystal|Resonant crystal landscape|wind exciting faint irregular resonances in a crystal landscape|alien
fungus|Alien fungal forest|a designed bed of soft organic creaks and diffuse spore-like rustles|alien
alienbirds|Alien aerial creatures|unfamiliar animal-like calls exchanged above an alien landscape|alien day
alienswarm|Alien insect swarm|a designed dry pulsing alien-insect swarm texture|alien night
aliensea|Alien tidal coast|unfamiliar viscous waves washing across an alien shoreline|alien
gasgiant|Gas-giant cloud storm|a designed deep atmospheric storm with immense turbulent pressure textures|space cinematic
meteors|Meteor-storm atmosphere|a designed diffuse roar and scattered distant debris rumbles across space|space cinematic disaster
derelict|Derelict spacecraft|a designed hollow low hull resonance and sparse unstable machinery noise|space cinematic
ancientmachine|Ancient alien machinery|a designed slow resonant machinery bed with unfamiliar mechanical textures|alien
energyfield|Alien energy field|a designed diffuse electrical field hiss with low fluctuating resonance|alien cinematic`,
};

export const ENVIRONMENT_SOURCES = ENVIRONMENT_GROUPS.flatMap(group =>
  catalogue[group.id].trim().split("\n").map(row => {
    const [slug, label, text, tags = ""] = row.split("|");
    return Object.freeze({ id: `${group.id}/${slug}`, group: group.id, label, text, tags });
  }));

export const SPACE_GROUPS = [
  { id: "outdoors", label: "Outdoor listening spaces" },
  { id: "small", label: "Small interiors" },
  { id: "large", label: "Large interiors" },
  { id: "stone", label: "Stone and underground spaces" },
  { id: "metal", label: "Metal and future spaces" },
];
const spaceRows = `
outdoors/open|Open outdoors|an open outdoor listening space with natural distance falloff and little enclosure reverberation
outdoors/forest|Sheltered forest|a sheltered forest listening space with soft diffuse reflections and foliage absorption
outdoors/courtyard|Outdoor courtyard|an enclosed outdoor courtyard with short scattered masonry reflections
outdoors/canyon|Rock canyon|an open rock canyon with long uneven reflected echoes
outdoors/snow|Snow-covered landscape|a snow-covered open landscape with strongly softened nearby reflections
outdoors/street|Narrow city street|a narrow street with short uneven reflections between surrounding facades
small/furnished|Furnished room|a furnished small room with short soft reverberation
small/bedroom|Bedroom|a bedroom with close soft reflections absorbed by bedding and fabric
small/bare|Bare small room|a bare small room with clear early reflections and a short hollow decay
small/kitchen|Tiled kitchen|a tiled kitchen with bright short hard-surface reflections
small/bathroom|Tiled bathroom|a small tiled bathroom with a compact bright reverberant decay
small/closet|Fabric-lined closet|a small fabric-lined enclosure with very dry close sound
small/office|Small office|a small office with restrained short reflections from desks and walls
small/cabin|Wooden cabin|a wooden cabin with warm short reflections and gentle timber resonance
large/warehouse|Empty warehouse|a large empty warehouse with broad hard reflections and a long diffuse decay
large/hangar|Aircraft hangar|a vast hangar with long metallic reflections and a spacious low-frequency tail
large/station|Station hall|a large station hall with diffuse hard-surface reflections
large/arena|Indoor arena|an indoor arena with broad late reflections and a long spacious decay
large/mall|Shopping atrium|a tall shopping atrium with layered distant reflections
large/theater|Theater auditorium|a theater auditorium with controlled broad reverberation softened by seats
large/atrium|Glass atrium|a tall glass atrium with bright long reflections
large/library|Library reading hall|a large reading hall with soft diffuse reflections absorbed by shelves and furnishings
stone/church|Stone church|a stone church with a long smooth reverberant tail
stone/cathedral|Cathedral|a vast cathedral with very long layered stone reverberation
stone/castle|Castle chamber|a thick-walled castle chamber with hollow stone reflections
stone/cave|Natural cave|a natural cave with irregular hollow echoes and uneven long reflections
stone/tunnel|Narrow tunnel|a narrow hard-walled tunnel with repeated lengthwise echoes
stone/subway|Subway tunnel|a broad concrete subway tunnel with long low resonances
stone/bunker|Concrete bunker|a concrete bunker with dense compact reflections and low room resonance
stone/catacomb|Catacombs|a branching stone catacomb with distant uneven reflected echoes
metal/cockpit|Spacecraft cockpit|a compact pressurized cockpit with short restrained equipment-bay reflections
metal/corridor|Metal spacecraft corridor|a narrow metal corridor with short bright reflections and faint panel resonance
metal/engine|Metal engine room|a metal engine room with dense low mechanical resonance and hard reflections
metal/cargo|Spacecraft cargo hold|a broad metal cargo hold with long hollow reflections
metal/habitat|Pressurized habitat|a furnished pressurized habitat with controlled short interior reflections
metal/airlock|Airlock chamber|a small metal airlock chamber with close bright reflections`;
export const ENVIRONMENT_SPACES = spaceRows.trim().split("\n").map(row => {
  const [id, label, text] = row.split("|"); return Object.freeze({ id, group: id.split("/")[0], label, text });
});

export const ENVIRONMENT_PATHS = [
  { id: "direct", label: "Direct / same space", text: "" },
  { id: "open-window", label: "Through an open window", text: "heard from outside through an open window" },
  { id: "closed-window", label: "Through a closed window", text: "heard through a closed window with softened high frequencies" },
  { id: "wall", label: "Through a wall or door", text: "muffled by an intervening wall or closed door" },
  { id: "structure", label: "Through the structure", text: "heard as structure-borne vibration through the surrounding material" },
  { id: "underwater", label: "Underwater transmission", text: "heard through surrounding water with a submerged listening perspective" },
  { id: "helmet", label: "Inside a helmet", text: "heard from within a sealed helmet with close enclosed resonance" },
  { id: "radio", label: "Through radio communications", text: "heard through a narrow-band radio channel with light transmission texture" },
];

// Complete starting points are curated combinations, not an automatically
// generated Cartesian product. Every source remains individually editable.
const recipeRows = `
dawn-woods|Dawn in the woods|outdoors/forest|birds/dawnchorus,vegetation/leaves,wind/breeze
noon-woods|Sunny woodland afternoon|outdoors/forest|birds/woodpeckers,insects/cicadas,vegetation/pine
night-woods|Forest at night|outdoors/forest|birds/owls,insects/crickets,vegetation/branches
autumn-woods|Autumn woodland|outdoors/forest|vegetation/dryleaves,wind/gusts,birds/crows
winter-woods|Snow-covered forest|outdoors/snow|vegetation/snowtrees,wind/polar,birds/ravens
tropical-day|Tropical forest by day|outdoors/forest|birds/parrots,animals/monkeys,vegetation/palms
tropical-night|Tropical forest at night|outdoors/forest|insects/treefrogs,insects/katydids,vegetation/vines
bamboo|Bamboo grove|outdoors/forest|vegetation/bamboo,birds/cuckoos,wind/breeze
meadow-day|Summer meadow by day|outdoors/open|vegetation/grass,insects/bees,birds/larks
meadow-night|Summer meadow at night|outdoors/open|insects/crickets,insects/katydids,wind/breeze
wetland-dawn|Wetland at dawn|outdoors/open|birds/cranes,birds/ducks,vegetation/reeds
wetland-night|Wetland at night|outdoors/open|insects/wetlandchorus,water/pond,animals/otters
lake-morning|Calm lake morning|outdoors/open|water/lake,birds/ducks,wind/breeze
river-valley|River valley|outdoors/canyon|water/river,wind/valley,birds/eagles
mountain-stream|Mountain stream|outdoors/open|water/stream,wind/ridge,birds/finches
waterfall|Waterfall gorge|outdoors/canyon|water/falls,water/rapids,vegetation/leaves
calm-beach|Calm daytime beach|outdoors/open|water/shore,birds/gulls,wind/sea
rocky-coast|Rocky coast|outdoors/open|water/rocksurf,wind/cliff,birds/terns
storm-coast|Storm-battered coast|outdoors/open|storms/atsea,water/surf,wind/gale
polar-coast|Polar coastline|outdoors/open|water/glacier,animals/seals,wind/polar
desert-day|Desert in daylight|outdoors/open|wind/desert,vegetation/sand,animals/camels
desert-storm|Desert sandstorm|outdoors/open|storms/sandstorm,wind/dunes,vegetation/brush
moor|Windswept moor|outdoors/open|wind/gusts,vegetation/heather,birds/ravens
blizzard|Mountain blizzard|outdoors/snow|storms/blizzard,precipitation/blowingsnow,wind/ridge
farm-dawn|Farm at dawn|outdoors/open|animals/roosters,animals/cattle,rural/irrigation
farm-noon|Farm at midday|outdoors/open|rural/tractor,animals/chickens,insects/cicadas
pasture|Quiet mountain pasture|outdoors/open|rural/bells,animals/sheep,wind/valley
rice-paddy|Summer rice paddies|outdoors/open|rural/rice,insects/frogs,insects/eveningcicadas
village-day|Preindustrial village by day|outdoors/courtyard|history/village,animals/donkeys,rural/well
medieval-market|Medieval market square|outdoors/courtyard|history/medievalmarket,history/carts,birds/pigeons
ancient-street|Ancient stone-paved street|outdoors/street|history/roman,history/ancientmarket,birds/doves
castle-yard|Castle courtyard|outdoors/courtyard|history/castle,history/stable,wind/flag
blacksmith|Medieval forge|small/bare|history/forge,disasters/hearth,wind/doorway
watermill|Old watermill|small/cabin|history/mill,water/stream,indoors/floorboards
sailing-ship|Wooden sailing vessel|small/cabin|history/sail,water/openocean,wind/masts
steam-city|Steam-era city|outdoors/street|history/steamtrain,history/steamworks,history/carts
city-day|Modern city by day|outdoors/street|city/street,transport/traffic,birds/sparrows
city-night|Quiet city at night|outdoors/street|city/emptycity,indoors/hvac,wind/alley
market-day|Busy modern market|outdoors/courtyard|city/market,transport/traffic,birds/pigeons
cafe|Afternoon cafe|small/furnished|city/cafe,indoors/refrigerator,city/street
library|Quiet reading hall|large/library|city/library,indoors/hvac,indoors/clock
train-ride|Train journey|small/cabin|transport/railcar,indoors/hvac,wind/window
harbor|Working harbor at noon|outdoors/open|transport/port,water/harbor,birds/gulls
airport|Airport terminal|large/station|transport/terminal,transport/airport,indoors/hvac
factory|Industrial factory floor|large/warehouse|industry/factory,industry/conveyor,industry/compressor
server-room|Data center|small/office|industry/server,indoors/hvac,industry/transformer
rain-room|Rain outside a quiet room|small/furnished|precipitation/glass,indoors/roomtone,indoors/clock
typhoon-cabin|Typhoon outside a cabin|small/cabin|storms/typhoon,precipitation/tiles,storms/distant
thunderstorm|Summer thunderstorm|outdoors/open|storms/summer,precipitation/puddles,vegetation/leaves
flooded-subway|Flooded subway|stone/subway|disasters/flood,water/sewer,indoors/pipes
quake-city|City after an earthquake|outdoors/street|disasters/aftershocks,disasters/debris,disasters/rescue
wildfire|Wildfire beyond the ridge|outdoors/open|disasters/forestfire,wind/gale,disasters/embers
volcano|Volcanic plain|outdoors/open|disasters/volcano,disasters/steam,disasters/lava
siege|Medieval siege in the distance|stone/castle|conflict/siege,conflict/medievalcamp,wind/window
bunker|Bunker during distant conflict|stone/bunker|conflict/bunker,conflict/artillery,industry/generator
ship-bridge|Pressurized spacecraft bridge|metal/cockpit|future/bridge,future/lifesupport,future/hull
station-garden|Orbital hydroponic garden|metal/habitat|future/hydroponics,future/lifesupport,future/rotation
damaged-station|Damaged orbital station|metal/corridor|future/damage,future/backup,future/hull
alien-night|Alien world at night|outdoors/open|cinematic/alienwind,cinematic/alienswarm,cinematic/fungus
cosmic-disaster|Cinematic cosmic disaster|metal/cargo|cinematic/solarstorm,cinematic/meteors,cinematic/deep`;
export const ENVIRONMENT_COMBINATIONS = recipeRows.trim().split("\n").map(row => {
  const [id, label, space, sourceList] = row.split("|");
  return Object.freeze({ id, label, space, layers: sourceList.split(",").map(source => ({
    source, intensity: "normal", distance: "middle", density: "natural", persistence: "natural", path: "direct", custom: "",
  })) });
});

export const environmentCatalogueCounts = () => ({ sources: ENVIRONMENT_SOURCES.length,
  spaces: ENVIRONMENT_SPACES.length, paths: ENVIRONMENT_PATHS.length, combinations: ENVIRONMENT_COMBINATIONS.length });
