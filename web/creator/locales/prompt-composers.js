// UI labels only; model-facing prompt prose is never translated here.
// Values are Korean, Japanese and Simplified Chinese; existing locale entries take precedence.
const entries = {
 "Camera technique categories": ["카메라 기법 분류", "カメラ技法のカテゴリ", "镜头技法分类"],
 "Motion examples show the camera idea, not the output of this recipe.": ["동작 예시는 카메라 움직임을 보여 주는 참고 자료이며, 이 레시피의 생성 결과가 아닙니다.", "動作例はカメラの動きを示す参考資料であり、このレシピの生成結果ではありません。", "动作示例用于展示镜头运动，不是此配方的生成结果。"],
 "Compose camera technique": ["카메라 기법 조합", "カメラ技法を組み立てる", "组合镜头技法"],
 "Similar motion": ["유사 동작", "類似の動き", "相似运动"],
 "Motion example": ["동작 예시", "動作例", "动作示例"],
 "Example unavailable": ["예시 없음", "作例なし", "暂无示例"],
 "Camera direction": ["카메라 지시문", "カメラの動作指示", "镜头运动指令"],
 "Notes & source": ["주의사항 · 출처", "注意点・出典", "注意事项与来源"],
 "Examples could not be loaded. You can still compose a technique.": ["예시를 불러오지 못했습니다. 기법은 계속 조합할 수 있습니다.", "作例を読み込めませんでした。技法の組み立ては続けられます。", "无法加载示例。仍可继续组合技法。"],
 "Zoom & approach": [
  "줌 · 접근",
  "ズーム・接近",
  "变焦与推进"
 ],
 "Pan & reveal": [
  "팬 · 드러내기",
  "パン・リビール",
  "摇摄与揭示"
 ],
 "Orbit & angle": [
  "공전 · 앵글",
  "周回・アングル",
  "环绕与角度"
 ],
 "Rise, descent & aerial": [
  "상승 · 하강 · 항공",
  "上昇・下降・空撮",
  "升降与航拍"
 ],
 "Follow the subject": [
  "피사체 추적",
  "被写体の追尾",
  "跟随主体"
 ],
 "Focus & viewpoint": [
  "초점 · 시점",
  "フォーカス・視点",
  "焦点与视点"
 ],
 "Panels, cuts & time": [
  "분할 · 컷 · 시간",
  "画面分割・カット・時間",
  "分屏、剪切与时间"
 ],
 "Experiment notes": [
  "실험 기록",
  "実験の記録",
  "实验记录"
 ],
 "Crash zoom in": [
  "크래시 줌 인",
  "クラッシュズームイン",
  "急速推近变焦"
 ],
 "Flat magnification from wide to tight; the camera body stays in place.": [
  "카메라는 제자리에 두고 와이드에서 클로즈업으로 평면 확대합니다.",
  "カメラ本体は固定し、ワイドからクローズアップへ平面的に拡大します。",
  "相机机身保持固定，从广角画面平面放大至特写。"
 ],
 "Source result used postprocessing": [
  "원본 결과에 후처리 사용",
  "元の結果は後処理を使用",
  "原始结果使用了后期处理"
 ],
 "Begin wide enough to leave room for magnification.": [
  "확대할 여유가 있도록 충분히 넓은 구도로 시작하세요.",
  "拡大の余地を残し、十分に広い構図から始めてください。",
  "以足够宽的构图开始，为放大留出空间。"
 ],
 "The source's final crash zoom used speed correction after rendering. A prompt alone did not produce the requested snap. This composer adds no postprocessing.": [
  "원본의 최종 크래시 줌은 렌더 후 속도를 보정했습니다. 프롬프트만으로 요청한 급격한 전환을 얻지는 못했습니다. 이 작성기는 후처리를 추가하지 않습니다.",
  "元の最終クラッシュズームにはレンダリング後の速度補正が使われました。プロンプトだけでは狙った急変を得られませんでした。この作成ツールは後処理を追加しません。",
  "原始最终急速变焦在渲染后进行了速度修正，仅靠提示词未能实现所需的瞬间切换。此编写器不会添加后期处理。"
 ],
 "Crash zoom out": [
  "크래시 줌 아웃",
  "クラッシュズームアウト",
  "急速拉远变焦"
 ],
 "Flat magnification from tight to wide, with a held opening and ending.": [
  "시작과 끝 구도를 유지하며 클로즈업에서 와이드로 평면 축소합니다.",
  "開始と終了の構図を保持し、クローズアップからワイドへ平面的に縮小します。",
  "保持开头与结尾构图，从特写平面缩小至广角画面。"
 ],
 "Begin tight; the target should be small and complete at the end.": [
  "가까운 구도로 시작하고 끝에는 대상 전체가 작게 보이도록 하세요.",
  "寄った構図から始め、最後は被写体全体が小さく見えるようにします。",
  "以近景开始，结束时让主体完整且较小地出现在画面中。"
 ],
 "Super dolly in": [
  "슈퍼 돌리 인",
  "スーパードリーイン",
  "超级快速推进"
 ],
 "Travel rapidly through a space while foreground objects sweep past the lens.": [
  "전경 물체가 렌즈 옆을 빠르게 지나가며 공간을 가로질러 전진합니다.",
  "前景の物体がレンズ脇を通り過ぎる中、空間を素早く前進します。",
  "快速穿过空间，让前景物体从镜头两侧掠过。"
 ],
 "Source visually reviewed": [
  "원저자 육안 검증",
  "作者が映像で確認",
  "原作者已目视验证"
 ],
 "Begin extreme wide, with the target small and distant.": [
  "대상이 멀리 작게 보이는 익스트림 와이드로 시작하세요.",
  "被写体が遠くに小さく見える極端なワイドから始めます。",
  "以主体远而小的超远景开始。"
 ],
 "Near foreground objects must pass the lens and leave the frame.": [
  "가까운 전경 물체가 렌즈 옆을 지나 화면 밖으로 나가야 합니다.",
  "近い前景の物体がレンズ脇を通り、画面外へ抜ける必要があります。",
  "近处前景物体必须经过镜头并移出画面。"
 ],
 "Travel corridor or path": [
  "카메라가 통과할 공간 · 경로",
  "移動する通路・経路",
  "相机行进通道或路线"
 ],
 "Near objects at the frame edges": [
  "화면 가장자리의 가까운 물체",
  "画面端にある近い物体",
  "画面边缘的近处物体"
 ],
 "Objects farther along the path": [
  "경로 중간의 더 먼 물체",
  "経路の先にある物体",
  "路线前方较远的物体"
 ],
 "Ground below the camera": [
  "카메라 아래의 지면",
  "カメラの下の地面",
  "相机下方地面"
 ],
 "Dolly zoom — widening depth": [
  "돌리 줌 — 깊이 확장",
  "ドリーズーム — 奥行き拡大",
  "推轨变焦 — 纵深扩展"
 ],
 "Keep the target the same size as the background recedes and spreads apart.": [
  "대상의 크기는 유지하고 배경은 멀어지며 펼쳐지게 합니다.",
  "被写体の大きさを保ち、背景が遠ざかって広がるようにします。",
  "保持主体大小不变，让背景后退并向外展开。"
 ],
 "Source subject lock was inconsistent": [
  "원본의 대상 크기 고정이 불안정했음",
  "元の被写体固定は不安定",
  "原始主体锁定不稳定"
 ],
 "Begin at the framing you want to keep; do not begin wide.": [
  "유지할 구도로 시작하세요. 넓은 구도로 시작하지 않습니다.",
  "維持したい構図から始めます。ワイドからは始めません。",
  "从要保持的构图开始，不要以宽景起始。"
 ],
 "Visible, trackable background structure makes the perspective change readable.": [
  "추적 가능한 배경 구조가 보여야 원근 변화가 잘 드러납니다.",
  "追跡できる背景の構造が見えると、遠近感の変化が分かりやすくなります。",
  "清晰可追踪的背景结构有助于呈现透视变化。"
 ],
 "Dolly zoom — compressing depth": [
  "돌리 줌 — 깊이 압축",
  "ドリーズーム — 奥行き圧縮",
  "推轨变焦 — 纵深压缩"
 ],
 "Keep the target the same size as the background flattens and looms closer.": [
  "대상의 크기는 유지하고 배경은 납작해지며 가까워지게 합니다.",
  "被写体の大きさを保ち、背景が平たく圧縮されて迫るようにします。",
  "保持主体大小不变，让背景压平并逼近。"
 ],
 "Weaker source evidence": [
  "원본 검증 근거가 부족함",
  "元の検証根拠が弱い",
  "原始验证依据较弱"
 ],
 "The source did not validate this direction with a working identity reference attached.": [
  "원본에서는 인물 참조가 정상 연결된 상태로 이 방향을 검증하지 않았습니다.",
  "元の検証では、人物参照が正常に接続された状態でこの方向を確認していません。",
  "原作者尚未在身份参考图正常连接的条件下验证此方向。"
 ],
 "Yo-yo zoom": [
  "요요 줌",
  "ヨーヨーズーム",
  "悠悠球变焦"
 ],
 "Zoom out, hold the distant view, then return to the original tight framing.": [
  "줌 아웃 후 먼 구도를 유지했다가 처음의 가까운 구도로 돌아옵니다.",
  "ズームアウトして遠い構図を保ち、元の寄った構図へ戻ります。",
  "拉远并保持远景，然后回到原始近景。"
 ],
 "Source proportions were imperfect": [
  "원본의 구간 비율이 불완전했음",
  "元の区間配分は不完全",
  "原始阶段比例不够理想"
 ],
 "Leave enough time for zoom out, a hold and the return.": [
  "줌 아웃 · 유지 · 복귀를 위한 시간을 충분히 확보하세요.",
  "ズームアウト、保持、復帰に十分な時間を確保してください。",
  "为拉远、停留和返回留出足够时间。"
 ],
 "Eyes in / detail push": [
  "눈 · 세부로 밀고 들어가기",
  "目・細部へのプッシュ",
  "推进至眼睛或细节"
 ],
 "Push past the whole target until one small detail fills the frame.": [
  "대상 전체를 넘어 작은 세부 하나가 화면을 채울 때까지 전진합니다.",
  "被写体全体を越えて寄り、小さな細部が画面を満たすまで前進します。",
  "越过主体整体的近景，继续推进直到一个小细节充满画面。"
 ],
 "Choose a small destination beyond an ordinary close-up.": [
  "일반 클로즈업보다 더 작은 최종 목적 부위를 지정하세요.",
  "通常のクローズアップよりさらに小さい到達点を選んでください。",
  "选择比普通特写更细小的最终目标。"
 ],
 "Final eye or structural detail": [
  "최종 눈 · 구조 세부",
  "最後に映す目・構造の細部",
  "最终眼睛或结构细节"
 ],
 "Whip pan": [
  "휩 팬",
  "ウィップパン",
  "甩镜"
 ],
 "Leave one target, blur across the space, and land on a second target.": [
  "첫 대상을 벗어나 공간을 빠르게 훑고 두 번째 대상에 멈춥니다.",
  "一つ目の被写体を離れ、空間を素早く横切って二つ目に着地します。",
  "离开第一个目标，快速掠过空间并停在第二个目标上。"
 ],
 "Name both the departure and arrival targets.": [
  "출발 대상과 도착 대상을 모두 지정하세요.",
  "出発側と到着側の被写体を両方指定してください。",
  "同时指定起始与到达目标。"
 ],
 "Arrival target": [
  "도착 대상",
  "到着側の被写体",
  "到达目标"
 ],
 "Arrival target's position": [
  "도착 대상의 위치",
  "到着側の被写体の位置",
  "到达目标的位置"
 ],
 "Pan direction": [
  "팬 방향",
  "パンの方向",
  "摇摄方向"
 ],
 "Slow pan reveal": [
  "느린 팬 리빌",
  "ゆっくりパンして発見",
  "慢摇揭示"
 ],
 "Pan across a place and discover the target at the end.": [
  "장소를 천천히 훑은 뒤 끝에서 대상을 발견합니다.",
  "場所をゆっくりパンし、最後に被写体を見せます。",
  "缓慢摇摄场景，在最后发现主体。"
 ],
 "The target begins outside the frame and is doing something when revealed.": [
  "대상은 화면 밖에서 시작하며 드러날 때 행동 중이어야 합니다.",
  "被写体は画面外から始まり、現れるときに何かをしている必要があります。",
  "主体开始时位于画面外，被揭示时正在进行某种动作。"
 ],
 "What is visible before the reveal": [
  "대상이 드러나기 전 보이는 것",
  "被写体が現れる前に見えるもの",
  "揭示前可见内容"
 ],
 "Revealed target's position and action": [
  "드러난 대상의 위치 · 행동",
  "現れた被写体の位置・動作",
  "揭示时主体的位置与动作"
 ],
 "Walk past camera": [
  "카메라 옆을 지나가기",
  "カメラの脇を通り過ぎる",
  "从相机旁走过"
 ],
 "The target approaches and passes beside the lens; the camera pans to follow.": [
  "대상이 다가와 렌즈 옆을 지나면 카메라가 팬으로 따라갑니다.",
  "被写体が近づいてレンズ脇を通り、カメラがパンで追います。",
  "主体靠近并从镜头旁经过，相机摇摄跟随。"
 ],
 "The target must travel toward and past the camera.": [
  "대상이 카메라 쪽으로 다가와 그 옆을 지나가야 합니다.",
  "被写体がカメラへ近づき、その脇を通り過ぎる必要があります。",
  "主体必须朝相机移动并从旁经过。"
 ],
 "Subject movement": [
  "대상 이동",
  "被写体の移動",
  "主体移动"
 ],
 "Walking": [
  "걷기",
  "歩行",
  "行走"
 ],
 "Moving vehicle or object": [
  "이동 중인 탈것 · 물체",
  "移動する乗り物・物体",
  "移动中的载具或物体"
 ],
 "Tilt up reveal": [
  "틸트 업 리빌",
  "ティルトアップで発見",
  "仰摇揭示"
 ],
 "Tilt from the target's lower detail to its upper detail without moving the camera.": [
  "카메라 위치는 고정하고 대상의 아래 세부에서 위 세부로 올려 비춥니다.",
  "カメラ位置を固定し、被写体の下の細部から上の細部へ見上げます。",
  "相机位置不变，从主体下部细节向上仰摇至上部细节。"
 ],
 "Keep the ending detail outside the opening frame.": [
  "마지막에 보일 세부는 시작 화면 밖에 두세요.",
  "最後に見せる細部は開始時の画面外に置いてください。",
  "让最终细节在起始画面之外。"
 ],
 "Starting lower detail": [
  "시작할 아래쪽 세부",
  "開始する下側の細部",
  "起始下部细节"
 ],
 "Ending upper detail": [
  "끝낼 위쪽 세부",
  "終点の上側の細部",
  "结束上部细节"
 ],
 "360 orbit": [
  "360도 공전",
  "360度周回",
  "360度环绕"
 ],
 "Complete a circle around the target and return to the original front view.": [
  "대상을 한 바퀴 완전히 돌고 처음의 정면 구도로 돌아옵니다.",
  "被写体を一周し、元の正面の構図に戻ります。",
  "绕主体完整一圈并回到原始正面视角。"
 ],
 "Leave space around the target for a complete orbit.": [
  "대상 주위에 한 바퀴 돌 공간을 확보하세요.",
  "被写体の周りに一周できる空間を確保してください。",
  "在主体周围留出完整环绕的空间。"
 ],
 "Hero spin": [
  "히어로 스핀",
  "ヒーロースピン",
  "英雄式环绕"
 ],
 "Orbit low around a target rising from a crouch.": [
  "웅크린 자세에서 일어나는 대상을 낮은 위치에서 공전합니다.",
  "しゃがんだ姿勢から立ち上がる被写体を低い位置から周回します。",
  "低机位环绕从蹲姿起身的主体。"
 ],
 "The target begins lowered and rises during the orbit.": [
  "대상은 낮은 자세로 시작하고 공전 중 일어납니다.",
  "被写体は低い姿勢から始まり、周回中に立ち上がります。",
  "主体以低姿态开始，在环绕过程中起身。"
 ],
 "Starting crouch or lowered pose": [
  "시작할 웅크린 · 낮춘 자세",
  "開始時のしゃがみ・低い姿勢",
  "起始蹲姿或低姿态"
 ],
 "Ending raised pose": [
  "끝낼 일어선 자세",
  "最後の立ち上がった姿勢",
  "结束时抬起的姿态"
 ],
 "Dutch angle": [
  "더치 앵글",
  "ダッチアングル",
  "荷兰角"
 ],
 "Roll into a tilted horizon and hold the canted composition.": [
  "지평선이 기울도록 카메라를 회전하고 그 구도를 유지합니다.",
  "水平線が傾くようカメラを回転させ、傾いた構図を保持します。",
  "滚转至地平线倾斜，并保持倾斜构图。"
 ],
 "A visible horizon or vertical structure makes the roll readable.": [
  "지평선이나 수직 구조가 보여야 회전이 잘 드러납니다.",
  "水平線や垂直の構造が見えると回転が分かりやすくなります。",
  "可见的地平线或垂直结构有助于呈现滚转。"
 ],
 "Roll direction": [
  "롤 회전 방향",
  "ロールの方向",
  "滚转方向"
 ],
 "Counterclockwise": [
  "반시계 방향",
  "反時計回り",
  "逆时针"
 ],
 "Clockwise": [
  "시계 방향",
  "時計回り",
  "顺时针"
 ],
 "Low-angle hero": [
  "로우 앵글 히어로",
  "ローアングルヒーロー",
  "低角度英雄镜头"
 ],
 "Look up from near ground level and push toward the target.": [
  "지면 가까이서 올려다보며 대상 쪽으로 전진합니다.",
  "地面近くから見上げ、被写体へ前進します。",
  "从接近地面的位置仰视并推进主体。"
 ],
 "Source angle was gentler than the name": [
  "원본은 이름보다 완만한 저각도였음",
  "元の角度は名称より穏やか",
  "原始低角度比名称所示更温和"
 ],
 "Fisheye-style close-up": [
  "어안 느낌 클로즈업",
  "魚眼風クローズアップ",
  "鱼眼风格特写"
 ],
 "Describe curved edges and exaggerated near perspective around a close target.": [
  "가까운 대상 주위의 휘어진 가장자리와 과장된 원근을 묘사합니다.",
  "近い被写体の周りに、曲がる画面端と誇張された近接遠近感を描写します。",
  "描述近处主体周围的弯曲边缘与夸张近距离透视。"
 ],
 "Source did not achieve a true fisheye bulge": [
  "원본은 완전한 어안 볼록 왜곡을 얻지 못했음",
  "元の結果は真の魚眼の膨らみに未到達",
  "原始结果未实现真正的鱼眼凸起畸变"
 ],
 "Describe the visible distortion rather than relying on a lens name.": [
  "렌즈 이름에만 의존하지 말고 보이는 왜곡을 설명하세요.",
  "レンズ名に頼らず、見える歪みを描写してください。",
  "描述可见畸变，不要只依赖镜头名称。"
 ],
 "Crane rise": [
  "크레인 상승",
  "クレーン上昇",
  "摇臂升起"
 ],
 "Follow a moving target from ground level, rise above it, and tilt down.": [
  "지면 높이에서 이동하는 대상을 따라가며 위로 올라가 내려다봅니다.",
  "地面の高さから移動する被写体を追い、上昇して見下ろします。",
  "从地面高度跟随移动主体，升至上方并俯摇。"
 ],
 "The target travels during the tracking move.": [
  "추적 촬영 중 대상이 이동해야 합니다.",
  "追尾撮影の間、被写体が移動する必要があります。",
  "跟拍期间主体需要移动。"
 ],
 "Running": [
  "달리기",
  "走行",
  "奔跑"
 ],
 "Aerial pullback": [
  "항공 후퇴",
  "上空へプルバック",
  "升空后拉"
 ],
 "Retreat and rise until the target becomes small and the wider place opens out.": [
  "후퇴하며 상승해 대상이 작아지고 더 넓은 장소가 드러나게 합니다.",
  "後退しながら上昇し、被写体が小さくなり周囲が広がるようにします。",
  "后退并升高，直到主体变小、更广的场景展开。"
 ],
 "Begin relatively close so the reveal has room to expand.": [
  "더 넓게 드러날 여유가 있도록 비교적 가까이서 시작하세요.",
  "広がりを見せる余地を作り、比較的近い位置から始めてください。",
  "从相对较近的位置开始，为场景展开留出空间。"
 ],
 "Wider place revealed": [
  "드러날 더 넓은 장소",
  "現れる広い場所",
  "将揭示的广阔场景"
 ],
 "Crane down": [
  "크레인 하강",
  "クレーン下降",
  "摇臂下降"
 ],
 "Descend from a high wide view and level out on the target.": [
  "높은 와이드에서 내려와 대상 높이에서 수평으로 맞춥니다.",
  "高いワイドの構図から降り、被写体の高さで水平にします。",
  "从高处宽景下降，在主体高度恢复水平。"
 ],
 "Source reviewed one render": [
  "원본은 렌더 1회만 확인",
  "元の検証は1回のレンダリング",
  "原始验证仅检查了一次渲染"
 ],
 "Begin high, wide and looking downward.": [
  "높고 넓은 구도로 내려다보며 시작하세요.",
  "高い位置から広く見下ろして始めてください。",
  "从高处宽景俯视开始。"
 ],
 "Jib up": [
  "지브 상승",
  "ジブアップ",
  "短摇臂上升"
 ],
 "Rise up and over the target, tilting down to reveal the place around it.": [
  "대상 위로 올라가 내려다보며 주변 장소를 드러냅니다.",
  "被写体の上へ上がり、下向きに傾けて周囲を見せます。",
  "升至主体上方，向下俯摇以揭示周围场景。"
 ],
 "Begin in a medium view with room above the target.": [
  "대상 위에 여유를 둔 미디엄 구도로 시작하세요.",
  "被写体の上に余白のあるミディアムから始めてください。",
  "以主体上方留有空间的中景开始。"
 ],
 "FPV-style dive": [
  "FPV 느낌 급강하",
  "FPV風ダイブ",
  "FPV风格俯冲"
 ],
 "Dive from high above, bank, skim low, then pull up to the target.": [
  "높은 곳에서 급강하하고 기울어 선회한 뒤 낮게 스쳐 대상 앞에서 올라옵니다.",
  "高所から急降下し、バンクして低空をかすめ、被写体へ上昇します。",
  "从高处俯冲、倾斜转弯、贴地掠过，再抬升至主体。"
 ],
 "Begin high and wide; provide a clear route toward the target.": [
  "높은 와이드로 시작하고 대상까지의 경로를 분명히 지정하세요.",
  "高いワイドから始め、被写体への明確な経路を指定してください。",
  "从高处宽景开始，提供通往主体的清晰路线。"
 ],
 "Descent route": [
  "하강 경로",
  "下降ルート",
  "下降路线"
 ],
 "Low flight surface": [
  "낮게 스쳐 갈 표면",
  "低空でかすめる面",
  "低空掠过的表面"
 ],
 "Overhead swing down": [
  "탑뷰에서 앞으로 내려오기",
  "真上から前へスイング",
  "从正上方摆降"
 ],
 "Travel a quarter-circle from straight overhead to a face-on view.": [
  "정수리 위에서 정면까지 4분의 1 원을 그리며 이동합니다.",
  "真上から正面まで、4分の1の円を描いて移動します。",
  "从正上方向正面沿四分之一圆弧移动。"
 ],
 "Use an open place; nearby tall structures may interfere with the arc.": [
  "열린 장소를 사용하세요. 가까운 높은 구조물이 궤적을 방해할 수 있습니다.",
  "開けた場所を使ってください。近くの高い構造物が軌道を妨げる場合があります。",
  "使用开阔场地，附近高大结构可能干扰圆弧路径。"
 ],
 "The source describes the viewpoint instead of naming a visible drone or rig.": [
  "원본은 드론이나 리그 이름 대신 카메라 시점 자체를 묘사합니다.",
  "元の記述は、映り込むドローンやリグの名称ではなく視点を描写しています。",
  "原文通过描述视点来表达，而不点名可能入镜的无人机或支架。"
 ],
 "Handheld tracking": [
  "핸드헬드 추적",
  "手持ち追尾",
  "手持跟拍"
 ],
 "Follow a moving target with strong stride-driven lurches and corrections.": [
  "움직이는 대상을 따라가며 발걸음에 맞춰 크게 흔들리고 구도를 보정합니다.",
  "動く被写体を追い、足運びに合わせた大きな揺れと構図補正を加えます。",
  "跟随移动主体，随步伐产生明显晃动与构图修正。"
 ],
 "The target moves quickly; the camera shake follows that movement.": [
  "대상이 빠르게 이동하고 그 움직임에 따라 카메라가 흔들립니다.",
  "被写体が素早く移動し、その動きに沿ってカメラが揺れます。",
  "主体快速移动，相机晃动随其运动而产生。"
 ],
 "Snorricam-style subject lock": [
  "스노리캠 느낌 대상 고정",
  "スノリカム風被写体固定",
  "胸挂式跟随主体锁定"
 ],
 "Lock the target at constant size while the moving world lurches behind it.": [
  "대상은 일정한 크기로 고정하고 뒤의 세상만 이동하며 흔들리게 합니다.",
  "被写体を一定の大きさに固定し、背後の世界が動いて揺れるようにします。",
  "将主体锁定为恒定大小，让后方世界移动晃动。"
 ],
 "The target must travel; a moving vehicle works, an immobile structure does not.": [
  "대상이 이동해야 합니다. 움직이는 탈것은 가능하지만 고정 구조물에는 맞지 않습니다.",
  "被写体の移動が必要です。動く乗り物には使えますが、固定した構造物には適しません。",
  "主体必须移动，行驶载具适用，静止建筑不适用。"
 ],
 "Describe the locked picture without naming a body-mounted rig.": [
  "몸에 장착하는 리그 이름 대신 고정된 화면 결과를 설명하세요.",
  "身体装着リグの名前ではなく、固定された画面の見え方を描写してください。",
  "描述锁定画面的效果，不要点名身体安装支架。"
 ],
 "Rooftop swing": [
  "옥상 스윙",
  "屋上スイング",
  "屋顶摆荡"
 ],
 "Track an airborne swing, landing and turn between elevated structures.": [
  "높은 구조물 사이의 공중 스윙 · 착지 · 돌아보기를 추적합니다.",
  "高い構造物の間での空中スイング、着地、振り向きを追います。",
  "跟拍高处结构之间的空中摆荡、落地与转身。"
 ],
 "Provide elevated structures, a connected swing path and a landing point.": [
  "높은 구조물과 연결된 스윙 경로, 착지 지점을 지정하세요.",
  "高い構造物、つながるスイング経路、着地点を指定してください。",
  "提供高处结构、连贯的摆荡路线及落点。"
 ],
 "State facing consistently during the swing, landing and turn.": [
  "스윙 · 착지 · 회전 단계마다 바라보는 방향을 일관되게 지정하세요.",
  "スイング、着地、回転の各段階で向きを一貫して指定してください。",
  "在摆荡、落地和转身各阶段一致地指定朝向。"
 ],
 "This template does not add the source's music, sound effects or character performance.": [
  "이 템플릿은 원본의 음악 · 효과음 · 인물 연기를 추가하지 않습니다.",
  "このテンプレートは、元の音楽・効果音・人物の演技を追加しません。",
  "此模板不会添加原文的音乐、音效或人物表演。"
 ],
 "Departure ledge or platform": [
  "출발할 난간 · 발판",
  "出発する縁・足場",
  "起跳边缘或平台"
 ],
 "Swing line and route": [
  "스윙 줄 · 경로",
  "スイングのロープ・経路",
  "摆荡绳索与路线"
 ],
 "Landing ledge or platform": [
  "착지할 난간 · 발판",
  "着地する縁・足場",
  "落地边缘或平台"
 ],
 "Rack focus": [
  "랙 포커스",
  "ラックフォーカス",
  "焦点转移"
 ],
 "Hold the camera still and transfer sharpness between two depth planes.": [
  "카메라는 고정하고 앞뒤 두 깊이 영역 사이에서 초점을 옮깁니다.",
  "カメラを固定し、二つの奥行きの面の間でピントを移します。",
  "固定相机，在前后两个纵深平面之间转移清晰度。"
 ],
 "Two visible depth planes and a clear focus destination are essential.": [
  "앞뒤 두 깊이 영역과 명확한 초점 도착 대상이 필요합니다.",
  "二つの奥行きの面と、明確なピントの移動先が必要です。",
  "需要同时可见的两个纵深平面和明确的对焦终点。"
 ],
 "The source used one near person and a far pair. That three-person arrangement is an example, not a universal requirement.": [
  "원본은 가까운 인물 1명과 먼 인물 2명을 사용했습니다. 인물 3명은 예시 구성이며 필수 조건은 아닙니다.",
  "元の例は手前に1人、奥に2人を使っています。この3人構成は例であり、必須条件ではありません。",
  "原例使用近处一人和远处两人，三人配置只是示例，并非通用要求。"
 ],
 "Far focus target or targets": [
  "먼 쪽 초점 대상",
  "奥側のフォーカス対象",
  "远处对焦目标"
 ],
 "Action or visual cue motivating focus": [
  "초점 이동을 유도할 행동 · 시각 단서",
  "ピント移動の動機となる動作・視覚的合図",
  "引导对焦的动作或视觉线索"
 ],
 "First-person POV": [
  "1인칭 시점",
  "一人称視点",
  "第一人称视角"
 ],
 "View the scene through an unseen viewer's eyes, with only their hand appearing.": [
  "보이지 않는 관찰자의 눈으로 장면을 보고 손만 화면에 나오게 합니다.",
  "姿を見せない観察者の目で場面を見せ、手だけが画面に入ります。",
  "通过不露面的观察者双眼观看场景，仅允许其手部入镜。"
 ],
 "Specify where the seen target starts and what the viewer does.": [
  "보이는 대상의 시작 위치와 관찰자의 행동을 지정하세요.",
  "見える被写体の開始位置と、観察者の行動を指定してください。",
  "指定可见主体的起始位置以及观察者的动作。"
 ],
 "Viewer's action and target's starting position": [
  "관찰자 행동 · 대상 시작 위치",
  "観察者の行動・被写体の開始位置",
  "观察者动作与主体起始位置"
 ],
 "Three-panel split screen": [
  "3분할 화면",
  "3分割画面",
  "三分屏"
 ],
 "Show one continuous action from three angles in panels revealed in order.": [
  "동일한 연속 동작을 세 각도에서 보여주고 패널을 차례로 엽니다.",
  "同じ連続動作を三つの角度から見せ、パネルを順に開きます。",
  "以三个角度展示同一连续动作，并依次揭示各分屏。"
 ],
 "Source layout worked; exact timing did not": [
  "원본의 배치는 성공, 정확한 시각은 불일치",
  "元の配置は成功、正確な時刻は不一致",
  "原始布局成功，精确时序未实现"
 ],
 "Choose one action readable from all three angles.": [
  "세 각도 모두에서 알아볼 수 있는 동작 하나를 고르세요.",
  "三つの角度すべてから分かる動作を一つ選んでください。",
  "选择从三个角度都能辨认的同一个动作。"
 ],
 "Panel reveals are ordered requests. Their exact timing is not guaranteed.": [
  "패널은 등장 순서만 요청하며 정확한 등장 시각은 보장되지 않습니다.",
  "パネルは出現順序の指定です。正確な出現時刻は保証されません。",
  "分屏揭示只指定先后顺序，无法保证精确出现时间。"
 ],
 "Common continuous action": [
  "세 패널의 공통 연속 동작",
  "各パネル共通の連続動作",
  "共同连续动作"
 ],
 "Left panel angle": [
  "왼쪽 패널 각도",
  "左パネルの角度",
  "左侧分屏角度"
 ],
 "Centre panel angle": [
  "가운데 패널 각도",
  "中央パネルの角度",
  "中间分屏角度"
 ],
 "Right panel angle": [
  "오른쪽 패널 각도",
  "右パネルの角度",
  "右侧分屏角度"
 ],
 "Cutaway montage": [
  "컷어웨이 몽타주",
  "カットアウェイ・モンタージュ",
  "插入镜头蒙太奇"
 ],
 "Cut from the target to four authored inserts, then return to the target.": [
  "대상에서 네 개의 지정한 삽입 장면으로 전환한 뒤 대상으로 돌아옵니다.",
  "被写体から指定した四つの挿入ショットへ切り替え、被写体に戻ります。",
  "从主体切至四个自定义插入镜头，再回到主体。"
 ],
 "Name each insert's object, action location and acting hand, then the ending position.": [
  "각 삽입 장면의 물체 · 동작 위치 · 사용하는 손과 마지막 위치를 지정하세요.",
  "各挿入ショットの物体、動作位置、使う手、最後の位置を指定してください。",
  "指定每个插入镜头的物体、动作位置、使用哪只手及最终位置。"
 ],
 "This composer keeps cuts inside the current segment. It does not add timeline segments, timestamps or sounds.": [
  "컷은 현재 구간 내부에 유지됩니다. 타임라인 구간 · 타임스탬프 · 소리를 추가하지 않습니다.",
  "カットは現在の区間内に保ちます。タイムライン区間、時刻、音は追加しません。",
  "切换保持在当前片段内部，不会添加时间线片段、时间戳或声音。"
 ],
 "Insert 1 — object, action and hand": [
  "삽입 1 — 물체 · 행동 · 손",
  "挿入1 — 物体・動作・手",
  "插入1 — 物体、动作与手"
 ],
 "Insert 2 — object, action and hand": [
  "삽입 2 — 물체 · 행동 · 손",
  "挿入2 — 物体・動作・手",
  "插入2 — 物体、动作与手"
 ],
 "Insert 3 — object, action and hand": [
  "삽입 3 — 물체 · 행동 · 손",
  "挿入3 — 物体・動作・手",
  "插入3 — 物体、动作与手"
 ],
 "Insert 4 — object, action and hand": [
  "삽입 4 — 물체 · 행동 · 손",
  "挿入4 — 物体・動作・手",
  "插入4 — 物体、动作与手"
 ],
 "Final position and visible results": [
  "마지막 위치 · 보이는 결과",
  "最後の位置・見える結果",
  "最终位置与可见结果"
 ],
 "Time-lapse surroundings": [
  "주변 타임랩스",
  "周囲のタイムラプス",
  "周围环境延时"
 ],
 "Keep the target at normal speed while surrounding activity rushes past.": [
  "대상은 보통 속도로 유지하고 주변 활동만 빠르게 흘려보냅니다.",
  "被写体は通常速度のまま、周囲の動きだけを速く流します。",
  "主体保持正常速度，让周围活动快速流动。"
 ],
 "Use a busy or visibly changing place so time-lapse has something to show.": [
  "타임랩스 변화가 드러나도록 분주하거나 변화가 보이는 장소를 쓰세요.",
  "タイムラプスが分かるよう、にぎやかな場所や変化の見える場所を使ってください。",
  "使用繁忙或明显变化的场所，以呈现延时效果。"
 ],
 "Target's subtle normal-speed movement": [
  "대상의 미세한 보통 속도 움직임",
  "被写体の通常速度の小さな動き",
  "主体细微的正常速度动作"
 ],
 "Surrounding activity and changes": [
  "주변의 활동 · 변화",
  "周囲の活動・変化",
  "周围活动与变化"
 ],
 "Bullet time — source experiment": [
  "불릿 타임 — 원본 실험",
  "バレットタイム — 元の実験",
  "子弹时间 — 原始实验"
 ],
 "Read the source's failed freeze-and-orbit experiment; no usable recipe was supplied.": [
  "동결과 공전을 함께 시도한 원본의 실패 기록입니다. 사용 가능한 레시피는 없습니다.",
  "静止と周回を同時に試した元の失敗記録です。使用可能なレシピはありません。",
  "这是原作者尝试冻结主体并环绕的失败记录，未提供可用配方。"
 ],
 "Source experiment failed; no recipe": [
  "원본 실험 실패 · 레시피 없음",
  "元の実験は失敗・レシピなし",
  "原始实验失败，无配方"
 ],
 "In this source experiment, freezing the person while orbiting reduced camera travel. That observation does not prove universal impossibility.": [
  "이 원본 실험에서는 인물을 동결한 채 공전하려 하자 카메라 이동이 줄었습니다. 이 관찰만으로 보편적으로 불가능하다고 단정할 수는 없습니다.",
  "この元の実験では、人物を静止させて周回させるとカメラ移動が減りました。この観察だけで普遍的に不可能だとは言えません。",
  "在该原始实验中，冻结人物并环绕使相机移动减少；这一观察不能证明此效果普遍无法实现。"
 ],
 "The source supplies no bullet-time recipe. Choose a normal orbit or write your own experimental camera direction; this composer does not add freeze-frame editing.": [
  "원본은 불릿 타임 레시피를 제공하지 않습니다. 일반 공전을 선택하거나 실험 지시문을 직접 작성하세요. 이 작성기는 정지 프레임 편집을 추가하지 않습니다.",
  "元の資料にバレットタイムのレシピはありません。通常の周回を選ぶか、独自の実験的な指示を書いてください。この作成ツールは静止フレーム編集を追加しません。",
  "原文未提供子弹时间配方。请选择普通环绕或自行编写实验性镜头指示；此编写器不会添加定格编辑。"
 ],
 "This prompt target changed. Reopen the camera composer.": [
  "편집 대상이 변경되었습니다. 카메라 작성기를 다시 여세요.",
  "編集対象が変わりました。カメラ作成ツールを開き直してください。",
  "提示词目标已更改，请重新打开相机编写器。"
 ],
 "Type a description or @ to cite registered material": [
  "설명을 쓰거나 @로 등록 자료를 인용하세요",
  "説明を入力するか、@で登録済みの素材を参照",
  "输入描述，或键入@引用已登记素材"
 ],
 "Editable camera preview": [
  "수정 가능한 카메라 미리보기",
  "編集できるカメラ指示プレビュー",
  "可编辑镜头预览"
 ],
 "Camera composer pages": [
  "카메라 작성기 페이지",
  "カメラ作成ツールのページ",
  "相机编写器页面"
 ],
 "Source recipe": [
  "원본 레시피",
  "元のレシピ",
  "原始配方"
 ],
 "Edit camera technique": [
  "카메라 기법 수정",
  "カメラ技法を編集",
  "编辑镜头技法"
 ],
 "Camera technique composer": [
  "카메라 기법 작성기",
  "カメラ技法の作成",
  "镜头技法编写器"
 ],
 "Camera directions for {target}": [
  "적용 대상: {target}",
  "適用先：{target}",
  "应用目标：{target}"
 ],
 "Tab": [
  "탭",
  "タブ",
  "选项卡"
 ],
 "Your preview edits are preserved. Refresh from controls only when you want to replace them.": [
  "미리보기에서 수정한 내용이 유지됩니다. 내용을 교체하려는 경우에만 설정으로 새로 만드세요.",
  "プレビューの編集内容を保持しています。置き換える場合だけ設定から更新してください。",
  "预览中的编辑已保留，仅在需要替换时从控件刷新。"
 ],
 "The preview follows your controls. You can edit it directly before applying.": [
  "미리보기가 설정을 따라갑니다. 적용 전에 직접 수정할 수 있습니다.",
  "プレビューは設定に追従します。適用前に直接編集できます。",
  "预览随控件更新，应用前可以直接编辑。"
 ],
 "Complete these fields: {fields}": [
  "다음 항목을 입력하세요: {fields}",
  "次の項目を入力してください：{fields}",
  "请完成以下字段：{fields}"
 ],
 "Required": [
  "필수",
  "必須",
  "必填"
 ],
 "Optional": [
  "선택",
  "任意",
  "选填"
 ],
 "Source observations": [
  "원본 실험 관찰",
  "元の実験での観察",
  "原始实验观察"
 ],
 "The source used 192 frames at 24 fps, about 8 seconds. This does not change your segment duration.": [
  "원본은 24fps · 192프레임, 약 8초를 사용했습니다. 현재 구간 길이는 바뀌지 않습니다.",
  "元の例は24fps・192フレーム、約8秒です。現在の区間の長さは変更しません。",
  "原例使用24fps、192帧，约8秒；这不会更改当前片段时长。"
 ],
 "The source used 124 frames at 24 fps, about 5.2 seconds. This does not change your segment duration.": [
  "원본은 24fps · 124프레임, 약 5.2초를 사용했습니다. 현재 구간 길이는 바뀌지 않습니다.",
  "元の例は24fps・124フレーム、約5.2秒です。現在の区間の長さは変更しません。",
  "原例使用24fps、124帧，约5.2秒；这不会更改当前片段时长。"
 ],
 "This segment is shorter than the source example. Several ordered phases may need more time.": [
  "현재 구간이 원본 예시보다 짧습니다. 여러 단계의 순차 동작에는 시간이 더 필요할 수 있습니다.",
  "この区間は元の例より短くなっています。複数の段階にはさらに時間が必要な場合があります。",
  "当前片段短于原例，多个顺序阶段可能需要更多时间。"
 ],
 "The source tested people. Animal, bird and object wording is an unverified adaptation, not a restriction on your target.": [
  "원본은 사람을 대상으로 시험했습니다. 동물 · 새 · 물체 표현은 미검증 확장이며 대상 선택을 제한하는 조건은 아닙니다.",
  "元の検証対象は人物です。動物・鳥・物体の表現は未検証の応用であり、対象の制限ではありません。",
  "原始测试对象为人。动物、鸟类和物体措辞属于未验证的改编，并非对目标的限制。"
 ],
 "This mirrored direction was not tested in the source examples.": [
  "이 반대 방향은 원본 예시에서 시험하지 않았습니다.",
  "この反転方向は元の例では検証されていません。",
  "原例未测试此镜像方向。"
 ],
 "Choose technique": [
  "기법 선택",
  "技法を選択",
  "选择技法"
 ],
 "Target & framing": [
  "대상 · 구도",
  "対象・構図",
  "目标与构图"
 ],
 "Shot details": [
  "촬영 세부",
  "ショットの詳細",
  "镜头详情"
 ],
 "Preview & apply": [
  "미리보기 · 적용",
  "プレビュー・適用",
  "预览与应用"
 ],
 "Search camera techniques": [
  "카메라 기법 검색",
  "カメラ技法を検索",
  "搜索镜头技法"
 ],
 "No matching camera techniques.": [
  "일치하는 카메라 기법이 없습니다.",
  "一致するカメラ技法がありません。",
  "没有匹配的镜头技法。"
 ],
 "Use 360 orbit instead": [
  "360도 공전 사용",
  "360度周回を使う",
  "改用360度环绕"
 ],
 "Compose this technique": [
  "이 기법 조합하기",
  "この技法を作成",
  "编写此技法"
 ],
 "Opening composition": [
  "시작 구도",
  "開始時の構図",
  "起始构图"
 ],
 "Camera target": [
  "촬영 대상",
  "撮影対象",
  "拍摄目标"
 ],
 "Select one or more registered targets with thumbnails, or write a target directly. No references are attached by this dialog.": [
  "썸네일에서 등록 대상 하나 이상을 고르거나 직접 설명하세요. 이 창은 참조 파일을 첨부하지 않습니다.",
  "サムネイルから登録済みの対象を一つ以上選ぶか、直接説明してください。この画面では参照ファイルを添付しません。",
  "通过缩略图选择一个或多个已登记目标，或直接描述；此对话框不会附加参考文件。"
 ],
 "Target kind": [
  "대상 종류",
  "対象の種類",
  "目标类型"
 ],
 "Person": [
  "사람",
  "人物",
  "人物"
 ],
 "Animal": [
  "동물",
  "動物",
  "动物"
 ],
 "Bird": [
  "새",
  "鳥",
  "鸟类"
 ],
 "Object": [
  "물체",
  "物体",
  "物体"
 ],
 "Opening framing is part of the camera request; it does not replace your existing prompt fields.": [
  "시작 구도는 카메라 지시문에 포함됩니다. 기존 프롬프트 입력필드를 대체하지 않습니다.",
  "開始構図はカメラ指示の一部です。既存のプロンプト欄は置き換えません。",
  "起始构图是镜头请求的一部分，不会替换现有提示词字段。"
 ],
 "Continue to shot details": [
  "촬영 세부로 이동",
  "ショットの詳細へ",
  "继续填写镜头详情"
 ],
 "Staging requirements": [
  "장면 배치 조건",
  "場面配置の条件",
  "场面调度要求"
 ],
 "This technique needs no extra target slots. Review its framing and preview.": [
  "이 기법은 추가 대상 입력이 필요 없습니다. 구도와 미리보기를 확인하세요.",
  "この技法に追加の対象入力は不要です。構図とプレビューを確認してください。",
  "此技法无需额外目标字段，请检查构图与预览。"
 ],
 "Details page {page} of {total}": [
  "세부 {page} / {total}페이지",
  "詳細 {page} / {total}ページ",
  "详情第{page}页，共{total}页"
 ],
 "Motion amplitude": [
  "움직임 크기",
  "動きの大きさ",
  "运动幅度"
 ],
 "Motion speed": [
  "움직임 속도",
  "動きの速度",
  "运动速度"
 ],
 "Recipe default / unspecified": [
  "별도 지정 안 함",
  "指定なし",
  "不指定"
 ],
 "Slow": [
  "느리게",
  "ゆっくり",
  "慢速"
 ],
 "Fast": [
  "빠르게",
  "速く",
  "快速"
 ],
 "Review preview": [
  "미리보기 확인",
  "プレビューを確認",
  "检查预览"
 ],
 "Refresh preview from controls": [
  "설정으로 미리보기 새로 만들기",
  "設定からプレビューを更新",
  "从控件刷新预览"
 ],
 "Only this camera direction is applied. Cast definitions, scene, dialogue, sounds, model settings and timeline lengths stay under their existing owners.": [
  "이 카메라 지시문만 적용합니다. 캐스트 정의 · 장면 · 대사 · 소리 · 모델 설정 · 타임라인 길이는 기존 항목에서 관리합니다.",
  "このカメラ指示だけを適用します。キャスト定義、場面、台詞、音、モデル設定、タイムラインの長さは既存の項目で管理します。",
  "仅应用此镜头指示。角色定义、场景、对白、声音、模型设置和时间线时长仍由原有字段管理。"
 ],
 "30 camera recipes + 1 experiment note": [
  "카메라 레시피 30개 + 실험 기록 1개",
  "カメラレシピ30件＋実験記録1件",
  "30个镜头配方＋1条实验记录"
 ],
 "Techniques · beta": [
  "기법 · 베타",
  "技法 · ベータ",
  "技法 · 测试版"
 ],
 "Screen text": [
  "화면 글자",
  "画面内の文字",
  "画面文字"
 ],
 "Environment sounds": [
  "환경음",
  "環境音",
  "环境音"
 ],
 "Sign": [
  "표지판",
  "看板",
  "标牌"
 ],
 "Shop sign": [
  "상점 간판",
  "店の看板",
  "店铺招牌"
 ],
 "Billboard": [
  "옥외 광고판",
  "屋外広告看板",
  "户外广告牌"
 ],
 "Poster": [
  "포스터",
  "ポスター",
  "海报"
 ],
 "Road sign": [
  "도로 표지판",
  "道路標識",
  "道路标志"
 ],
 "Neon sign": [
  "네온 간판",
  "ネオンサイン",
  "霓虹招牌"
 ],
 "Screen": [
  "화면",
  "画面",
  "屏幕"
 ],
 "Phone screen": [
  "휴대전화 화면",
  "スマートフォンの画面",
  "手机屏幕"
 ],
 "Computer display": [
  "컴퓨터 화면",
  "パソコンの画面",
  "电脑显示屏"
 ],
 "Book cover": [
  "책 표지",
  "本の表紙",
  "书籍封面"
 ],
 "Product label": [
  "제품 라벨",
  "商品のラベル",
  "产品标签"
 ],
 "Package": [
  "포장",
  "パッケージ",
  "包装"
 ],
 "Clothing": [
  "의류",
  "衣服",
  "服装"
 ],
 "Wall lettering": [
  "벽면 글자",
  "壁面の文字",
  "墙面文字"
 ],
 "Title card": [
  "제목 화면",
  "タイトルカード",
  "标题画面"
 ],
 "Subtitle": [
  "자막",
  "字幕",
  "字幕"
 ],
 "Floating title": [
  "공중에 떠 있는 제목",
  "空中に浮かぶタイトル",
  "悬浮标题"
 ],
 "Holographic display": [
  "홀로그램 화면",
  "ホログラム表示",
  "全息显示"
 ],
 "Above the entrance": [
  "입구 위",
  "入口の上",
  "入口上方"
 ],
 "On the door": [
  "문 위",
  "扉の上",
  "门上"
 ],
 "On the wall": [
  "벽 위",
  "壁の上",
  "墙上"
 ],
 "On the window": [
  "창문 위",
  "窓の上",
  "窗上"
 ],
 "On the object": [
  "물체 위",
  "物体の上",
  "物体上"
 ],
 "In the foreground": [
  "전경",
  "手前",
  "前景中"
 ],
 "In the background": [
  "배경",
  "背景",
  "背景中"
 ],
 "Upper left": [
  "왼쪽 위",
  "左上",
  "左上"
 ],
 "Upper center": [
  "가운데 위",
  "上中央",
  "上方居中"
 ],
 "Upper right": [
  "오른쪽 위",
  "右上",
  "右上"
 ],
 "Center left": [
  "왼쪽 가운데",
  "左中央",
  "左侧居中"
 ],
 "Center": [
  "가운데",
  "中央",
  "居中"
 ],
 "Center right": [
  "오른쪽 가운데",
  "右中央",
  "右侧居中"
 ],
 "Lower left": [
  "왼쪽 아래",
  "左下",
  "左下"
 ],
 "Lower center": [
  "가운데 아래",
  "下中央",
  "下方居中"
 ],
 "Lower right": [
  "오른쪽 아래",
  "右下",
  "右下"
 ],
 "Along the bottom edge": [
  "아래쪽 가장자리를 따라",
  "下端に沿って",
  "沿底部边缘"
 ],
 "Along the top edge": [
  "위쪽 가장자리를 따라",
  "上端に沿って",
  "沿顶部边缘"
 ],
 "Simple sans serif": [
  "간결한 고딕체",
  "シンプルなサンセリフ体",
  "简洁无衬线字体"
 ],
 "Classic serif": [
  "고전적인 세리프체",
  "クラシックなセリフ体",
  "经典衬线字体"
 ],
 "Bold display lettering": [
  "굵은 제목용 글자",
  "太い見出し文字",
  "粗体展示文字"
 ],
 "Thin elegant lettering": [
  "가늘고 우아한 글자",
  "細く上品な文字",
  "纤细优雅的文字"
 ],
 "Handwritten lettering": [
  "손글씨",
  "手書き文字",
  "手写文字"
 ],
 "Brush lettering": [
  "붓글씨",
  "ブラシ文字",
  "笔刷文字"
 ],
 "Monospaced lettering": [
  "고정폭 글자",
  "等幅文字",
  "等宽文字"
 ],
 "Rounded lettering": [
  "둥근 글자",
  "丸みのある文字",
  "圆润文字"
 ],
 "Condensed lettering": [
  "폭이 좁은 글자",
  "幅の狭い文字",
  "窄体文字"
 ],
 "Retro lettering": [
  "복고풍 글자",
  "レトロな文字",
  "复古文字"
 ],
 "Futuristic lettering": [
  "미래적인 글자",
  "未来的な文字",
  "未来风格文字"
 ],
 "Traditional calligraphy": [
  "전통 서예체",
  "伝統的な書道文字",
  "传统书法文字"
 ],
 "Very large": [
  "매우 크게",
  "とても大きく",
  "特大"
 ],
 "Regular": [
  "보통",
  "標準",
  "常规"
 ],
 "Bold": [
  "굵게",
  "太字",
  "粗体"
 ],
 "Heavy": [
  "아주 굵게",
  "極太",
  "特粗"
 ],
 "Black": [
  "검정",
  "黒",
  "黑色"
 ],
 "Warm white": [
  "따뜻한 흰색",
  "暖かみのある白",
  "暖白色"
 ],
 "Amber": [
  "호박색",
  "琥珀色",
  "琥珀色"
 ],
 "Red": [
  "빨강",
  "赤",
  "红色"
 ],
 "Silver": [
  "은색",
  "銀色",
  "银色"
 ],
 "Gold": [
  "금색",
  "金色",
  "金色"
 ],
 "Pastel pink": [
  "파스텔 분홍",
  "パステルピンク",
  "淡粉色"
 ],
 "Turquoise": [
  "청록색",
  "ターコイズ",
  "绿松石色"
 ],
 "Purple": [
  "보라",
  "紫",
  "紫色"
 ],
 "Plain lettering": [
  "장식 없는 글자",
  "装飾のない文字",
  "无装饰文字"
 ],
 "Thin outline": [
  "얇은 테두리",
  "細い縁取り",
  "细描边"
 ],
 "Soft shadow": [
  "부드러운 그림자",
  "柔らかい影",
  "柔和阴影"
 ],
 "Raised lettering": [
  "양각 글자",
  "浮き彫り文字",
  "凸起文字"
 ],
 "Engraved lettering": [
  "음각 글자",
  "彫り込み文字",
  "雕刻文字"
 ],
 "Painted lettering": [
  "페인트로 쓴 글자",
  "ペンキで描いた文字",
  "涂绘文字"
 ],
 "Glowing neon": [
  "빛나는 네온",
  "光るネオン",
  "发光霓虹"
 ],
 "Illuminated lettering": [
  "조명이 비추는 글자",
  "照明に照らされた文字",
  "照明文字"
 ],
 "Metal lettering": [
  "금속 글자",
  "金属製の文字",
  "金属文字"
 ],
 "Worn lettering": [
  "낡고 닳은 글자",
  "かすれた文字",
  "磨损文字"
 ],
 "Translucent lettering": [
  "반투명 글자",
  "半透明の文字",
  "半透明文字"
 ],
 "Visible from the start": [
  "처음부터 보임",
  "最初から表示",
  "从开始时显示"
 ],
 "Appears at the chosen time": [
  "지정한 시점에 나타남",
  "指定時刻に表示",
  "在指定时间出现"
 ],
 "Fades in": [
  "서서히 나타남",
  "フェードイン",
  "淡入"
 ],
 "Drops from above": [
  "위에서 떨어져 등장",
  "上から落ちてくる",
  "从上方落下"
 ],
 "Rises slowly from below": [
  "아래에서 천천히 올라옴",
  "下からゆっくり上がる",
  "从下方缓慢升起"
 ],
 "Slides in from the left": [
  "왼쪽에서 밀려 들어옴",
  "左からスライドイン",
  "从左侧滑入"
 ],
 "Slides in from the right": [
  "오른쪽에서 밀려 들어옴",
  "右からスライドイン",
  "从右侧滑入"
 ],
 "Types on letter by letter": [
  "한 글자씩 입력되듯 나타남",
  "一文字ずつ入力される",
  "逐字打出"
 ],
 "Reveals behind the camera movement": [
  "카메라가 움직이며 드러남",
  "カメラの移動に伴って現れる",
  "随镜头移动显现"
 ],
 "Lights up gradually": [
  "서서히 불이 켜짐",
  "徐々に点灯する",
  "逐渐亮起"
 ],
 "Stays fixed in place": [
  "제자리에 고정",
  "その場に固定",
  "固定在原位"
 ],
 "Stops at the chosen position": [
  "지정한 위치에서 멈춤",
  "指定位置で止まる",
  "在指定位置停下"
 ],
 "Moves slowly left to right": [
  "왼쪽에서 오른쪽으로 천천히 이동",
  "左から右へゆっくり移動",
  "从左向右缓慢移动"
 ],
 "Moves slowly right to left": [
  "오른쪽에서 왼쪽으로 천천히 이동",
  "右から左へゆっくり移動",
  "从右向左缓慢移动"
 ],
 "Scrolls upward": [
  "위로 스크롤",
  "上へスクロール",
  "向上滚动"
 ],
 "Follows the referenced surface": [
  "참조한 표면을 따라 움직임",
  "参照した面に追従",
  "跟随引用表面移动"
 ],
 "Gentle floating motion": [
  "부드럽게 떠다님",
  "穏やかに浮遊",
  "轻柔漂浮"
 ],
 "Visible until the end": [
  "끝까지 보임",
  "最後まで表示",
  "显示到结束"
 ],
 "Disappears at the chosen time": [
  "지정한 시점에 사라짐",
  "指定時刻に消える",
  "在指定时间消失"
 ],
 "Fades out": [
  "서서히 사라짐",
  "フェードアウト",
  "淡出"
 ],
 "Slides out of frame": [
  "화면 밖으로 밀려 나감",
  "スライドして画面外へ",
  "滑出画面"
 ],
 "Lights switch off": [
  "불이 꺼짐",
  "消灯する",
  "熄灯"
 ],
 "Text to insert": [
  "넣을 글자",
  "挿入する文字",
  "要插入的文字"
 ],
 "Custom value": [
  "직접 입력",
  "カスタム値",
  "自定义值"
 ],
 "Appearance time": [
  "나타나는 시점",
  "表示開始時刻",
  "出现时间"
 ],
 "Start time (seconds)": [
  "시작 시각(초)",
  "開始時刻（秒）",
  "开始时间（秒）"
 ],
 "Video end": [
  "영상 끝",
  "動画の終わり",
  "视频结束"
 ],
 "End time (seconds)": [
  "종료 시각(초)",
  "終了時刻（秒）",
  "结束时间（秒）"
 ],
 "Whole video": [
  "영상 전체",
  "動画全体",
  "整个视频"
 ],
 "Beginning": [
  "처음",
  "冒頭",
  "开头"
 ],
 "Middle": [
  "중간",
  "中盤",
  "中间"
 ],
 "Near the end": [
  "끝부분",
  "終盤",
  "接近结尾"
 ],
 "Enter text and choose an end time after the start time.": [
  "글자를 입력하고 시작 시각보다 뒤의 종료 시각을 선택하세요.",
  "文字を入力し、開始時刻より後の終了時刻を選んでください。",
  "请输入文字，并选择晚于开始时间的结束时间。"
 ],
 "Exact screen text": [
  "화면에 표시할 정확한 글자",
  "画面に表示する正確な文字",
  "画面中显示的准确文字"
 ],
 "Text surface": [
  "글자를 표시할 표면",
  "文字を表示する面",
  "文字显示表面"
 ],
 "Position": [
  "위치",
  "位置",
  "位置"
 ],
 "Referenced surface (optional)": [
  "참조할 표면(선택)",
  "参照する面（任意）",
  "引用表面（可选）"
 ],
 "Lettering style": [
  "글자 스타일",
  "文字の書体",
  "文字风格"
 ],
 "Lettering size": [
  "글자 크기",
  "文字の大きさ",
  "文字大小"
 ],
 "Lettering weight": [
  "글자 굵기",
  "文字の太さ",
  "文字粗细"
 ],
 "Lettering color": [
  "글자 색",
  "文字の色",
  "文字颜色"
 ],
 "Lettering appearance": [
  "글자 모양·효과",
  "文字の見た目",
  "文字外观"
 ],
 "Spacing or extra appearance": [
  "글자 간격·추가 모양",
  "文字間隔・追加の装飾",
  "字距或其他外观"
 ],
 "Entrance": [
  "등장",
  "登場",
  "入场"
 ],
 "While visible": [
  "표시 중 동작",
  "表示中の動き",
  "显示期间"
 ],
 "Exit": [
  "퇴장",
  "退場",
  "退场"
 ],
 "Additional instructions": [
  "추가 지시",
  "追加の指示",
  "补充指令"
 ],
 "This writes a video prompt, not a graphic overlay. Exact fonts, spelling and timing depend on the model.": [
  "영상 생성용 프롬프트를 작성합니다. 글자를 직접 합성하는 기능은 아니며, 정확한 글꼴·표기·시간은 모델에 따라 달라집니다.",
  "動画生成用のプロンプトを作成します。文字を直接合成する機能ではなく、正確なフォント・表記・タイミングはモデルに左右されます。",
  "此功能编写视频生成提示词，不会直接叠加图形。准确的字体、文字和时间取决于模型。"
 ],
 "Use this original field instead of its active result": [
  "활성 결과 대신 이 원본 필드 사용",
  "有効な結果の代わりにこの元の項目を使う",
  "使用此原始字段替代当前生效的结果"
 ],
 "Save changes": [
  "변경 저장",
  "変更を保存",
  "保存更改"
 ],
 "Add chip": [
  "칩 추가",
  "チップを追加",
  "添加标签块"
 ],
 "Reopen this dialogue from its shot to link both sides of the cut.": [
  "컷 양쪽을 연결하려면 해당 샷에서 이 대사를 다시 여세요.",
  "カットの両側をつなぐには、この台詞をそのショットから開き直してください。",
  "要连接切镜两侧，请从所属镜头重新打开此对白。"
 ],
 "The linked shot changed. Reopen the dialogue before applying.": [
  "연결할 샷이 변경되었습니다. 적용하기 전에 대사를 다시 여세요.",
  "接続先のショットが変更されました。適用する前に台詞を開き直してください。",
  "关联镜头已更改。请重新打开对白后再应用。"
 ],
 "The linked dialogue markers changed. Link the shots again before applying.": [
  "연결한 대사의 표식이 변경되었습니다. 적용하기 전에 샷을 다시 연결하세요.",
  "接続した台詞のマーカーが変更されました。適用する前にショットを接続し直してください。",
  "关联对白的标记已更改。请重新连接镜头后再应用。"
 ],
 "Remove speaker": [
  "화자 제외",
  "話者を外す",
  "移除说话者"
 ],
 "Add speaker": [
  "화자 추가",
  "話者を追加",
  "添加说话者"
 ],
 "Speaker mode": [
  "화자 구성",
  "話者の構成",
  "说话者模式"
 ],
 "One speaker": [
  "한 명",
  "一人",
  "单人"
 ],
 "Speak or sing together": [
  "함께 말하기·노래하기",
  "一緒に話す・歌う",
  "一起说话或演唱"
 ],
 "Select at least two people. They share the same words or lyrics; separate lines are used for different parts.": [
  "두 명 이상 선택하세요. 같은 대사나 가사를 함께 발성합니다. 서로 다른 파트는 대사를 나눠 작성하세요.",
  "二人以上を選んでください。同じ台詞や歌詞を一緒に発声します。異なるパートは別の台詞として作成してください。",
  "请选择至少两人。他们会共同说出相同对白或演唱相同歌词；不同声部请分别编写。"
 ],
 "Use selected speakers": [
  "선택한 화자 사용",
  "選択した話者を使う",
  "使用所选说话者"
 ],
 "Dialogue text with inline instructions": [
  "내부 지시를 포함한 대사",
  "内部指示を含む台詞",
  "含行内指令的对白"
 ],
 "Select spoken words before applying emphasis.": [
  "강조할 대사 부분을 먼저 선택하세요.",
  "強調する台詞を先に選択してください。",
  "请先选中要强调的台词。"
 ],
 "Advanced section": [
  "고급 기능 구분",
  "詳細機能の分類",
  "高级功能分类"
 ],
 "Inline effects": [
  "대사 내부 효과",
  "台詞内の効果",
  "对白内效果"
 ],
 "Cuts and ending": [
  "컷 연결·끝 처리",
  "カット接続・終わり方",
  "切镜衔接与结尾"
 ],
 "Effects inside this dialogue": [
  "이 대사 안에 넣을 효과",
  "この台詞内に入れる効果",
  "此对白内部的效果"
 ],
 "Experimental": [
  "실험 기능",
  "実験的",
  "实验功能"
 ],
 "Emphasize selection": [
  "선택 부분 강조",
  "選択部分を強調",
  "强调所选内容"
 ],
 "Select words for <i> emphasis. Other effects insert their literal instruction at the cursor without replacing spoken words.": [
  "<i>로 강조할 대사 부분을 선택하세요. 나머지 효과는 대사를 지우지 않고 커서 위치에 지시 표기를 삽입합니다.",
  "<i>で強調する台詞を選択してください。他の効果は台詞を置き換えず、カーソル位置に指示表記を挿入します。",
  "选中台词以添加<i>强调。其他效果会在光标处插入指令原文，不会替换台词。"
 ],
 "These are experimental in-dialogue cues. Timing, loudness and voice behavior are not guaranteed. You can edit their exact text here.": [
  "대사 내부에 넣는 실험 지시입니다. 시간·음량·목소리 반응은 보장되지 않습니다. 여기서 표기를 직접 편집할 수 있습니다.",
  "台詞内に入れる実験的な指示です。タイミング・音量・声の反応は保証されません。ここで表記を直接編集できます。",
  "这些是对白内的实验性指令，不保证准确的时间、音量或发声表现。可在此直接编辑指令文本。"
 ],
 "Independent nonverbal sounds are created with the separate Nonverbal sounds button outside this dialogue.": [
  "독립적인 비언어 발성은 대사 밖의 별도 ‘비언어 소리’ 버튼으로 만듭니다.",
  "独立した非言語の声は、台詞の外にある別の「非言語の声」ボタンから作成します。",
  "独立的非语言发声请通过此对白外单独的“非语言声音”按钮创建。"
 ],
 "Both existing dialogue chips will be updated when you apply. Their shot structure stays in place.": [
  "적용하면 기존 대사 칩 두 개가 함께 바뀝니다. 샷 구성은 유지됩니다.",
  "適用すると既存の台詞チップ二つが一緒に更新されます。ショット構成は維持されます。",
  "应用时将同时更新两个现有对白标签块，保留原有镜头结构。"
 ],
 "Video ending": [
  "영상 끝 처리",
  "動画の終わり方",
  "视频结尾处理"
 ],
 "Finish normally": [
  "자연스럽게 마침",
  "通常どおり終える",
  "正常结束"
 ],
 "Cut off at video end": [
  "영상 끝에서 말을 끊음",
  "動画の最後で台詞を切る",
  "在视频结尾截断台词"
 ],
 "The guide writes <cutoff>. H3 generation converts it to the native <|cutoff|> token; your editable text keeps the guide spelling.": [
  "가이드는 <cutoff>로 표기합니다. H3 생성 시 기본 토큰 <|cutoff|>로 변환되며, 편집 원문은 가이드 표기를 유지합니다.",
  "ガイドでは<cutoff>と表記されます。H3生成時にネイティブトークン<|cutoff|>へ変換され、編集用の原文はガイドの表記を維持します。",
  "指南写作<cutoff>。H3生成时会转换为原生标记<|cutoff|>，可编辑文本仍保留指南中的写法。"
 ],
 "Start of this line": [
  "이 대사 시작",
  "この台詞の始まり",
  "此句开头"
 ],
 "New line": [
  "새 대사",
  "新しい台詞",
  "新台词"
 ],
 "Continues from previous shot": [
  "이전 샷의 대사를 이어받음",
  "前のショットから続く",
  "接续上一镜头"
 ],
 "End of this line": [
  "이 대사 끝",
  "この台詞の終わり",
  "此句结尾"
 ],
 "Ends in this shot": [
  "이 샷에서 마침",
  "このショットで終える",
  "在此镜头结束"
 ],
 "Continues into next shot": [
  "다음 샷까지 이어짐",
  "次のショットへ続く",
  "延续至下一镜头"
 ],
 "Link previous shot dialogue": [
  "이전 샷 대사와 연결",
  "前のショットの台詞と接続",
  "连接上一镜头对白"
 ],
 "Link next shot dialogue": [
  "다음 샷 대사와 연결",
  "次のショットの台詞と接続",
  "连接下一镜头对白"
 ],
 "Use matching <scenetrans> markers on the two existing dialogue pieces around a cut in one generation. Separate generations do not share a continuous voice track.": [
  "한 번의 생성 안에서 컷 양쪽의 기존 대사 두 부분에 짝을 이루는 <scenetrans>를 사용하세요. 별도 생성끼리는 연속된 음성 트랙을 공유하지 않습니다.",
  "一回の生成内で、カット前後の既存の台詞二つに対応する<scenetrans>を使ってください。別々の生成は連続した音声トラックを共有しません。",
  "请在同一次生成中，给切镜两侧现有的两段对白添加配对的<scenetrans>标记。独立生成之间不共享连续语音轨道。"
 ],
 "Cancel linked update": [
  "연결 변경 취소",
  "接続の変更を取り消す",
  "取消关联更改"
 ],
 "Automatic pairing is available when editing existing dialogue beside another shot in the same generation. Manual markers affect only this dialogue.": [
  "같은 생성 구간의 이웃 샷에 기존 대사가 있을 때 자동으로 짝지을 수 있습니다. 수동 표식은 이 대사만 바꿉니다.",
  "同じ生成区間の隣のショットに既存の台詞がある場合、自動で接続できます。手動のマーカーはこの台詞だけを変更します。",
  "同一生成区间的相邻镜头存在现有对白时，可自动配对。手动标记仅影响此对白。"
 ],
 "Advanced effects": [
  "고급 효과",
  "詳細な効果",
  "高级效果"
 ],
 "Short pause": [
  "짧은 쉼",
  "短い間",
  "短暂停顿"
 ],
 "Long pause": [
  "긴 쉼",
  "長い間",
  "长暂停顿"
 ],
 "Softer delivery": [
  "더 부드럽게 발성",
  "より柔らかく発声",
  "更轻柔地发声"
 ],
 "Inhale": [
  "숨 들이쉬기",
  "息を吸う",
  "吸气"
 ],
 "Breath": [
  "숨소리",
  "息遣い",
  "呼吸声"
 ],
 "Giggles": [
  "킥킥 웃음",
  "くすくす笑い",
  "咯咯轻笑"
 ],
 "Nervous laugh": [
  "긴장한 웃음",
  "緊張した笑い",
  "紧张地笑"
 ],
 "Wheezing": [
  "쌕쌕거림",
  "ぜいぜいする息",
  "喘鸣"
 ],
 "Choose one complete dialogue in each shot.": [
  "각 샷에서 완전한 대사 하나씩 선택하세요.",
  "各ショットから完全な台詞を一つずつ選んでください。",
  "请在每个镜头中各选择一段完整对白。"
 ],
 "Choose dialogue with an existing Cast speaker binding.": [
  "기존 Cast 화자와 연결된 대사를 선택하세요.",
  "既存のCast話者に紐づいた台詞を選んでください。",
  "请选择已绑定现有Cast说话者的对白。"
 ],
 "Dialogue can cross a cut only between adjacent shots in one generation.": [
  "대사는 한 번의 생성 안에서 이웃한 샷 사이의 컷만 이어갈 수 있습니다.",
  "台詞をカット越しに続けられるのは、一回の生成内で隣り合うショット間だけです。",
  "对白只能跨越同一次生成中相邻镜头之间的切镜。"
 ],
 "Choose the same speaker or speaker group on both sides of the cut.": [
  "컷 양쪽에서 같은 화자 또는 같은 화자 그룹을 선택하세요.",
  "カットの前後で同じ話者または話者グループを選んでください。",
  "请在切镜两侧选择相同的说话者或说话者组合。"
 ],
 "Remove the end cutoff before continuing into the next shot.": [
  "다음 샷으로 이어가려면 영상 끝의 말 끊기 설정을 먼저 없애세요.",
  "次のショットへ続けるには、末尾の台詞切断を先に解除してください。",
  "要延续到下一镜头，请先移除结尾截断标记。"
 ],
 "Near": [
  "가까이",
  "近く",
  "近处"
 ],
 "Middle distance": [
  "중간 거리",
  "中距離",
  "中距离"
 ],
 "Far": [
  "멀리",
  "遠く",
  "远处"
 ],
 "Natural density": [
  "자연스러운 밀도",
  "自然な密度",
  "自然密度"
 ],
 "Sparse": [
  "성기게",
  "まばら",
  "稀疏"
 ],
 "Dense": [
  "촘촘하게",
  "密に",
  "密集"
 ],
 "Natural occurrence": [
  "자연스러운 발생",
  "自然な発生",
  "自然发生"
 ],
 "Continuous": [
  "계속 이어짐",
  "連続",
  "连续"
 ],
 "Intermittent": [
  "간헐적으로",
  "断続的",
  "间歇"
 ],
 "Slow swells": [
  "천천히 커졌다 작아짐",
  "ゆっくり強弱をつける",
  "缓慢起伏"
 ],
 "Custom sound": [
  "직접 작성한 소리",
  "独自の音",
  "自定义声音"
 ],
 "Listening space": [
  "청취 공간",
  "音を聴く空間",
  "聆听空间"
 ],
 "Custom acoustics": [
  "직접 작성한 공간 음향",
  "独自の空間音響",
  "自定义空间声学"
 ],
 "An environment composer requires a field-owned target.": [
  "환경음 작성기에는 편집할 입력필드가 필요합니다.",
  "環境音の作成には編集対象の入力欄が必要です。",
  "环境音编写器需要一个所属字段的目标。"
 ],
 "Environment composer": [
  "환경음 작성기",
  "環境音の作成",
  "环境音编写器"
 ],
 "Edit listening space": [
  "청취 공간 수정",
  "聴取空間を編集",
  "编辑聆听空间"
 ],
 "Edit environment layer": [
  "환경음 레이어 수정",
  "環境音レイヤーを編集",
  "编辑环境音层"
 ],
 "Apply changes": [
  "변경 적용",
  "変更を適用",
  "应用更改"
 ],
 "Insert environment": [
  "환경음 넣기",
  "環境音を挿入",
  "插入环境音"
 ],
 "This soundscape changed while the composer was open. Reopen it before applying.": [
  "작성기를 연 뒤 환경음이 변경되었습니다. 적용하기 전에 다시 여세요.",
  "作成画面を開いている間に環境音が変わりました。適用前に開き直してください。",
  "编写器打开期间声音环境已更改，请重新打开后再应用。"
 ],
 "Choose a sound or listening space first.": [
  "소리 또는 청취 공간을 먼저 선택하세요.",
  "音または聴取空間を先に選択してください。",
  "请先选择声音或聆听空间。"
 ],
 "The environment could not be applied.": [
  "환경음을 적용하지 못했습니다.",
  "環境音を適用できませんでした。",
  "无法应用环境音。"
 ],
 "One listening-space chip": [
  "청취 공간 칩 1개",
  "聴取空間チップ1個",
  "1个聆听空间标签块"
 ],
 "One environment-layer chip": [
  "환경음 레이어 칩 1개",
  "環境音レイヤーチップ1個",
  "1个环境音层标签块"
 ],
 "Current sound layers": [
  "현재 소리 레이어",
  "現在の音レイヤー",
  "当前声音层"
 ],
 "Search environment sounds": [
  "환경음 검색",
  "環境音を検索",
  "搜索环境音"
 ],
 "Search sounds, animals, weather, era or time of day": [
  "소리 · 동물 · 날씨 · 시대 · 시간대 검색",
  "音・動物・天候・時代・時間帯を検索",
  "搜索声音、动物、天气、时代或时段"
 ],
 "Choose a category": [
  "분류 선택",
  "カテゴリーを選択",
  "选择分类"
 ],
 "Back to sounds": [
  "소리 목록으로",
  "音の一覧に戻る",
  "返回声音列表"
 ],
 "Realistic space and cinematic space are searchable descriptions. Mix any sounds or write your own.": [
  "현실 공간과 영화적 공간은 검색용 설명입니다. 원하는 소리를 자유롭게 섞거나 직접 작성하세요.",
  "現実的な空間と映画的な空間は検索用の説明です。自由に音を組み合わせるか、直接記述してください。",
  "真实空间与电影化空间是可搜索的描述。可自由混合声音或自行编写。"
 ],
 "Custom sound description": [
  "직접 작성할 소리 설명",
  "独自の音の説明",
  "自定义声音描述"
 ],
 "Optional custom sound description; English is recommended for the prompt": [
  "선택 사항: 직접 소리 설명을 작성하세요. 프롬프트는 영어를 권장합니다",
  "任意で音の説明を記述できます。プロンプトは英語を推奨します",
  "可选自定义声音描述，提示词建议使用英语"
 ],
 "Sound transmission": [
  "소리 전달 경로",
  "音の伝達経路",
  "声音传播路径"
 ],
 "Texture density": [
  "소리 질감 밀도",
  "音の質感の密度",
  "声音质感密度"
 ],
 "Occurrence": [
  "발생 방식",
  "発生の仕方",
  "发生方式"
 ],
 "Sound prominence": [
  "소리의 두드러짐",
  "音の目立ち方",
  "声音突出程度"
 ],
 "Listening distance": [
  "청취 거리",
  "聴取距離",
  "聆听距离"
 ],
 "Fewer sound options": [
  "소리 옵션 접기",
  "音の設定を減らす",
  "收起声音选项"
 ],
 "More sound options": [
  "소리 옵션 더 보기",
  "音の設定を増やす",
  "更多声音选项"
 ],
 "Sound layer view": [
  "소리 레이어 보기",
  "音レイヤーの表示",
  "声音层视图"
 ],
 "Browse sounds": [
  "소리 찾아보기",
  "音を探す",
  "浏览声音"
 ],
 "Layer settings": [
  "레이어 설정",
  "レイヤー設定",
  "层设置"
 ],
 "Prominence changes the written description. It does not guarantee audio volume or add another source.": [
  "두드러짐은 지시문의 표현을 바꿉니다. 실제 음량을 보장하거나 다른 음원을 추가하지는 않습니다.",
  "目立ち方は記述を変更します。実際の音量を保証したり、別の音源を追加したりはしません。",
  "突出程度只更改文字描述，不保证实际音量，也不会添加其他声源。"
 ],
 "Search listening spaces": [
  "청취 공간 검색",
  "聴取空間を検索",
  "搜索聆听空间"
 ],
 "Optional custom listening-space description": [
  "선택 사항: 청취 공간 직접 설명",
  "任意で聴取空間を記述",
  "可选自定义聆听空间描述"
 ],
 "No shared listening space": [
  "공통 청취 공간 없음",
  "共通の聴取空間なし",
  "不使用共享聆听空间"
 ],
 "The listening space describes shared reflections and enclosure. It does not add birds, weather or equipment.": [
  "청취 공간은 공통 반사음과 둘러싸인 공간의 성질을 설명합니다. 새 · 날씨 · 장비 소리를 추가하지 않습니다.",
  "聴取空間は共通の反射音や囲まれ方を記述します。鳥、天候、機器の音は追加しません。",
  "聆听空间描述共同的反射与封闭特征，不会添加鸟鸣、天气或设备声音。"
 ],
 "Saved combinations are unavailable until saved data can be loaded.": [
  "저장 데이터를 불러오기 전에는 저장 조합을 사용할 수 없습니다.",
  "保存データを読み込むまで、保存済みの組み合わせは使用できません。",
  "保存数据加载完成前，无法使用已保存组合。"
 ],
 "Could not save environment combinations.": [
  "환경음 조합을 저장하지 못했습니다.",
  "環境音の組み合わせを保存できませんでした。",
  "无法保存环境音组合。"
 ],
 "Environment combinations saved.": [
  "환경음 조합을 저장했습니다.",
  "環境音の組み合わせを保存しました。",
  "环境音组合已保存。"
 ],
 "Search environment combinations": [
  "환경음 조합 검색",
  "環境音の組み合わせを検索",
  "搜索环境音组合"
 ],
 "Loading saved combinations…": [
  "저장한 조합 불러오는 중…",
  "保存済みの組み合わせを読み込み中…",
  "正在加载已保存组合…"
 ],
 "Save current combination": [
  "현재 조합 저장",
  "現在の組み合わせを保存",
  "保存当前组合"
 ],
 "Combination library": [
  "조합 보관함",
  "組み合わせライブラリ",
  "组合库"
 ],
 "Built-in combinations": [
  "기본 제공 조합",
  "内蔵の組み合わせ",
  "内置组合"
 ],
 "Combinations save sound choices and acoustics. They do not save a person, reference file or target field.": [
  "조합에는 소리 선택과 공간 음향을 저장합니다. 인물 · 참조 파일 · 적용 입력필드는 저장하지 않습니다.",
  "組み合わせには音の選択と空間音響を保存します。人物、参照ファイル、適用先の入力欄は保存しません。",
  "组合保存声音选择与空间声学，不保存人物、参考文件或目标字段。"
 ],
 "English prompt preview": [
  "영문 프롬프트 미리보기",
  "英語プロンプトのプレビュー",
  "英文提示词预览"
 ],
 "Preset descriptions use English. Custom wording is kept as entered. Each sound and listening space becomes its own editable chip.": [
  "프리셋 지시문은 영어로 작성됩니다. 직접 입력한 표현은 그대로 유지합니다. 각 소리와 청취 공간은 개별 수정 가능한 칩으로 들어갑니다.",
  "プリセットの指示は英語です。独自の表現は入力どおり保持します。各音と聴取空間は個別に編集できるチップになります。",
  "预设描述使用英语，自定义措辞按原样保留。每种声音和聆听空间均成为可独立编辑的标签块。"
 ],
 "This composer writes only overall_soundscape. Dialogue, action-synchronized Foley and background music are managed separately.": [
  "이 작성기는 overall_soundscape만 작성합니다. 대사 · 동작에 맞춘 폴리 · 배경음악은 별도로 관리합니다.",
  "この作成ツールはoverall_soundscapeだけを記述します。台詞、動作に同期するフォーリー、背景音楽は別に管理します。",
  "此编写器仅编写overall_soundscape。对白、与动作同步的拟音和背景音乐分别管理。"
 ],
 "Sound layers": [
  "소리 레이어",
  "音レイヤー",
  "声音层"
 ],
 "Combinations": [
  "조합",
  "組み合わせ",
  "组合"
 ],
 "Could not load saved environment combinations.": [
  "저장한 환경음 조합을 불러오지 못했습니다.",
  "保存済みの環境音の組み合わせを読み込めませんでした。",
  "无法加载已保存环境音组合。"
 ],
 "Gentle open-air breeze": [
  "부드러운 야외 산들바람",
  "穏やかな屋外のそよ風",
  "轻柔的户外微风"
 ],
 "Uneven wind gusts": [
  "불규칙한 돌풍",
  "不規則な突風",
  "不规则阵风"
 ],
 "Open-country gale": [
  "탁 트인 들판의 강풍",
  "開けた野原の強風",
  "开阔田野的强风"
 ],
 "Mountain ridge wind": [
  "산등성이의 바람",
  "山の尾根を吹く風",
  "山脊风"
 ],
 "Valley wind": [
  "계곡 바람",
  "谷を吹き抜ける風",
  "山谷风"
 ],
 "Desert wind": [
  "사막 바람",
  "砂漠の風",
  "沙漠风"
 ],
 "Wind over dunes": [
  "모래언덕을 넘는 바람",
  "砂丘を渡る風",
  "掠过沙丘的风"
 ],
 "Tundra wind": [
  "툰드라 바람",
  "ツンドラの風",
  "苔原风"
 ],
 "Polar wind": [
  "극지의 바람",
  "極地の風",
  "极地风"
 ],
 "Sea breeze": [
  "바닷바람",
  "海風",
  "海风"
 ],
 "Coastal cliff wind": [
  "해안 절벽의 바람",
  "海岸の崖を吹く風",
  "海岸悬崖的风"
 ],
 "Courtyard drafts": [
  "안뜰을 도는 바람",
  "中庭を巡る風",
  "庭院中的穿堂风"
 ],
 "Alley wind": [
  "골목 바람",
  "路地を吹き抜ける風",
  "巷道风"
 ],
 "Wind at a window": [
  "창가의 바람",
  "窓辺の風",
  "窗边的风"
 ],
 "Wind through cracks": [
  "틈새로 새는 바람",
  "隙間を通る風",
  "穿过缝隙的风"
 ],
 "Draft through a doorway": [
  "문간으로 드는 바람",
  "出入り口を通る風",
  "穿过门口的风"
 ],
 "Chimney wind": [
  "굴뚝을 울리는 바람",
  "煙突を鳴らす風",
  "烟囱中的风声"
 ],
 "Wind through wires": [
  "전선을 울리는 바람",
  "電線を鳴らす風",
  "掠过电线的风鸣"
 ],
 "Wind through rigging": [
  "돛줄 사이의 바람",
  "帆船の索具を抜ける風",
  "穿过船索的风"
 ],
 "Air through a vent": [
  "환기구의 공기 흐름",
  "換気口を通る空気",
  "通风口气流"
 ],
 "Wind against canvas": [
  "천막을 때리는 바람",
  "帆布を揺らす風",
  "吹打帆布的风"
 ],
 "Flags in the wind": [
  "바람에 펄럭이는 깃발",
  "風にはためく旗",
  "迎风飘动的旗帜"
 ],
 "Wind along a fence": [
  "울타리를 지나는 바람",
  "柵沿いを吹く風",
  "沿围栏吹过的风"
 ],
 "Wind over roof tiles": [
  "기와 위를 스치는 바람",
  "屋根瓦を渡る風",
  "掠过屋瓦的风"
 ],
 "Fine drizzle": [
  "가느다란 이슬비",
  "細かな霧雨",
  "细密毛毛雨"
 ],
 "Steady rain": [
  "꾸준히 내리는 비",
  "降り続く雨",
  "持续降雨"
 ],
 "Heavy downpour": [
  "거센 폭우",
  "激しい豪雨",
  "倾盆大雨"
 ],
 "Passing rain shower": [
  "지나가는 소나기",
  "通り雨",
  "过境阵雨"
 ],
 "Rain on leaves": [
  "나뭇잎에 내리는 비",
  "葉に降る雨",
  "雨打树叶"
 ],
 "Rain on grass": [
  "풀밭에 내리는 비",
  "草に降る雨",
  "雨落草地"
 ],
 "Rain on bare soil": [
  "맨땅에 내리는 비",
  "土に降る雨",
  "雨落泥土"
 ],
 "Rain in puddles": [
  "물웅덩이에 떨어지는 비",
  "水たまりに落ちる雨",
  "雨落水洼"
 ],
 "Rain on glass": [
  "유리창에 내리는 비",
  "ガラスに当たる雨",
  "雨打玻璃"
 ],
 "Rain on a tin roof": [
  "양철 지붕에 내리는 비",
  "トタン屋根に降る雨",
  "雨打铁皮屋顶"
 ],
 "Rain on roof tiles": [
  "기와에 내리는 비",
  "屋根瓦に降る雨",
  "雨打屋瓦"
 ],
 "Rain on canvas": [
  "천막에 내리는 비",
  "帆布に降る雨",
  "雨打帆布"
 ],
 "Rain on a parked car": [
  "주차된 차에 내리는 비",
  "駐車中の車に降る雨",
  "雨打停放的汽车"
 ],
 "Rain on an umbrella": [
  "우산에 내리는 비",
  "傘に当たる雨",
  "雨打伞面"
 ],
 "Rainwater in gutters": [
  "빗물받이를 흐르는 빗물",
  "雨どいを流れる雨水",
  "雨水流过檐沟"
 ],
 "Drops from eaves": [
  "처마에서 떨어지는 물방울",
  "軒から落ちるしずく",
  "屋檐滴水"
 ],
 "Wind-driven rain spray": [
  "바람에 흩날리는 빗줄기",
  "風に吹きつけられる雨しぶき",
  "风吹雨雾"
 ],
 "Sleet": [
  "진눈깨비",
  "みぞれ",
  "雨夹雪"
 ],
 "Hailstones": [
  "우박",
  "ひょう",
  "冰雹"
 ],
 "Hail on a metal roof": [
  "금속 지붕을 때리는 우박",
  "金属屋根に当たるひょう",
  "冰雹敲打金属屋顶"
 ],
 "Falling snow on clothing": [
  "옷에 내려앉는 눈",
  "衣服に降りかかる雪",
  "雪落衣物"
 ],
 "Blowing snow": [
  "바람에 날리는 눈",
  "地吹雪",
  "风吹积雪"
 ],
 "Freezing rain": [
  "얼어붙는 비",
  "着氷性の雨",
  "冻雨"
 ],
 "Thawing snow drips": [
  "녹은 눈에서 떨어지는 물",
  "雪解けのしずく",
  "融雪滴水"
 ],
 "Distant rolling thunder": [
  "멀리서 구르는 천둥",
  "遠くで響く雷鳴",
  "远处滚雷"
 ],
 "Overhead thunder": [
  "머리 위에서 울리는 천둥",
  "頭上の雷鳴",
  "头顶雷鸣"
 ],
 "Sharp thunder cracks": [
  "날카롭게 터지는 천둥",
  "鋭く裂ける雷鳴",
  "尖锐炸雷"
 ],
 "Summer thunderstorm": [
  "여름 뇌우",
  "夏の雷雨",
  "夏季雷雨"
 ],
 "Rotating storm ambience": [
  "회전성 폭풍 환경음",
  "回転する嵐の環境音",
  "旋转风暴环境声"
 ],
 "Tropical thunderstorm": [
  "열대 뇌우",
  "熱帯の雷雨",
  "热带雷雨"
 ],
 "Monsoon storm": [
  "몬순 폭풍우",
  "モンスーンの暴風雨",
  "季风暴雨"
 ],
 "Typhoon wind field": [
  "태풍권의 바람",
  "台風の暴風域",
  "台风风场"
 ],
 "Typhoon rain bands": [
  "태풍의 비구름대",
  "台風の雨雲帯",
  "台风雨带"
 ],
 "Hurricane coastal roar": [
  "허리케인 해안의 굉음",
  "ハリケーンの海岸の轟音",
  "飓风海岸轰鸣"
 ],
 "Cyclone over open land": [
  "개활지의 사이클론",
  "開けた陸地のサイクロン",
  "开阔陆地上的气旋"
 ],
 "Tornado in the distance": [
  "멀리 있는 토네이도",
  "遠方の竜巻",
  "远处的龙卷风"
 ],
 "Waterspout offshore": [
  "해상의 용오름",
  "沖合の水上竜巻",
  "近海水龙卷"
 ],
 "Dust storm": [
  "먼지 폭풍",
  "砂塵嵐",
  "尘暴"
 ],
 "Sandstorm": [
  "모래 폭풍",
  "砂嵐",
  "沙尘暴"
 ],
 "Blizzard": [
  "거센 눈보라",
  "猛吹雪",
  "暴风雪"
 ],
 "Polar whiteout": [
  "극지의 화이트아웃",
  "極地のホワイトアウト",
  "极地白茫风暴"
 ],
 "Mountain storm": [
  "산악 폭풍",
  "山の嵐",
  "山地风暴"
 ],
 "Storm at sea": [
  "해상의 폭풍",
  "海の嵐",
  "海上风暴"
 ],
 "Storm moving away": [
  "멀어지는 폭풍",
  "遠ざかる嵐",
  "逐渐远去的风暴"
 ],
 "Gentle shoreline waves": [
  "잔잔한 해안 파도",
  "穏やかな波打ち際",
  "轻柔岸边海浪"
 ],
 "Breaking surf": [
  "부서지는 파도",
  "砕ける波",
  "破碎的海浪"
 ],
 "Rocky coast surf": [
  "바위 해안의 파도",
  "岩場に打ち寄せる波",
  "岩岸拍浪"
 ],
 "Waves over pebbles": [
  "자갈을 쓸고 가는 파도",
  "小石を洗う波",
  "海浪冲刷卵石"
 ],
 "Open ocean swell": [
  "넓은 바다의 너울",
  "外洋のうねり",
  "外海涌浪"
 ],
 "Harbor water": [
  "항구의 물결",
  "港の水音",
  "港湾水声"
 ],
 "Lake shore": [
  "호숫가의 물결",
  "湖畔の波",
  "湖岸水波"
 ],
 "Quiet pond ripples": [
  "고요한 연못의 잔물결",
  "静かな池のさざ波",
  "静池涟漪"
 ],
 "Small stream": [
  "작은 시냇물",
  "小さな小川",
  "潺潺小溪"
 ],
 "Woodland brook": [
  "숲속 개울",
  "森の小川",
  "林间溪流"
 ],
 "Broad river": [
  "넓은 강",
  "幅広い川",
  "宽阔河流"
 ],
 "River rapids": [
  "강의 급류",
  "川の急流",
  "河流急湍"
 ],
 "Waterfall": [
  "폭포",
  "滝",
  "瀑布"
 ],
 "Stone fountain": [
  "석조 분수",
  "石造りの噴水",
  "石制喷泉"
 ],
 "Canal water": [
  "운하의 물결",
  "運河の水音",
  "运河水声"
 ],
 "Storm drain flow": [
  "빗물 배수구의 흐름",
  "雨水排水口の流れ",
  "雨水排水口水流"
 ],
 "Underground water channel": [
  "지하 수로",
  "地下水路",
  "地下水道"
 ],
 "Cave water drips": [
  "동굴의 물방울",
  "洞窟のしずく",
  "洞穴滴水"
 ],
 "Underwater bubbles": [
  "수중 기포",
  "水中の泡",
  "水下气泡"
 ],
 "Lake ice creaks": [
  "호수 얼음의 삐걱임",
  "湖の氷のきしみ",
  "湖冰吱嘎声"
 ],
 "Ice settling": [
  "얼음이 가라앉으며 내는 소리",
  "氷の沈み込み音",
  "冰层沉降声"
 ],
 "Glacier creaks": [
  "빙하의 삐걱임",
  "氷河のきしみ",
  "冰川吱嘎声"
 ],
 "Distant glacier calving": [
  "멀리서 무너지는 빙하",
  "遠方の氷河の崩落",
  "远处冰川崩解"
 ],
 "Slush against a shore": [
  "해안에 부딪히는 살얼음",
  "岸に触れるシャーベット状の氷",
  "碎冰拍岸"
 ],
 "Earth tremor": [
  "미약한 지진",
  "地面の微動",
  "地面微震"
 ],
 "Earthquake ambience": [
  "지진 환경음",
  "地震の環境音",
  "地震环境声"
 ],
 "Distant aftershocks": [
  "멀리서 느껴지는 여진",
  "遠方の余震",
  "远处余震"
 ],
 "Settling rubble": [
  "잔해가 가라앉는 소리",
  "がれきの沈み込み音",
  "瓦砾沉降声"
 ],
 "Distant structural collapse": [
  "멀리서 무너지는 구조물",
  "遠方の建造物の崩壊",
  "远处建筑坍塌"
 ],
 "Landslide in the distance": [
  "멀리서 일어나는 산사태",
  "遠方の地滑り",
  "远处山体滑坡"
 ],
 "Rockfall slope": [
  "비탈의 낙석",
  "斜面の落石",
  "坡面落石"
 ],
 "Distant avalanche": [
  "멀리서 일어나는 눈사태",
  "遠方の雪崩",
  "远处雪崩"
 ],
 "Volcanic rumble": [
  "화산의 낮은 울림",
  "火山の地鳴り",
  "火山低鸣"
 ],
 "Distant eruption": [
  "멀리서 일어나는 분화",
  "遠方の噴火",
  "远处火山喷发"
 ],
 "Lava flow": [
  "용암의 흐름",
  "溶岩流",
  "熔岩流"
 ],
 "Geyser field": [
  "간헐천 지대",
  "間欠泉地帯",
  "间歇泉区"
 ],
 "Geothermal steam": [
  "지열 증기",
  "地熱の蒸気",
  "地热蒸汽"
 ],
 "Small open fire": [
  "작은 야외 불",
  "小さな直火",
  "小型露天火堆"
 ],
 "Campfire bed": [
  "모닥불 환경음",
  "焚き火の環境音",
  "篝火环境声"
 ],
 "Hearth fire": [
  "벽난로의 불",
  "暖炉の火",
  "壁炉火焰"
 ],
 "Forest fire": [
  "산불",
  "森林火災",
  "森林火灾"
 ],
 "Grass fire": [
  "풀밭의 화재",
  "草原の火災",
  "草地火灾"
 ],
 "Building fire": [
  "건물 화재",
  "建物火災",
  "建筑火灾"
 ],
 "Smoldering aftermath": [
  "불이 잦아든 뒤의 잔불",
  "火災後のくすぶり",
  "火后余烬"
 ],
 "Floodwater": [
  "범람하는 물",
  "洪水の水流",
  "洪水水流"
 ],
 "Coastal inundation": [
  "해안 침수",
  "沿岸の浸水",
  "海岸淹没"
 ],
 "Distant disaster sirens": [
  "멀리 울리는 재난 경보",
  "遠方の災害警報",
  "远处灾害警报"
 ],
 "Rescue operations in the distance": [
  "멀리서 진행되는 구조 작업",
  "遠方の救助活動",
  "远处救援作业"
 ],
 "Leaf canopy rustle": [
  "수관의 나뭇잎 소리",
  "樹冠の葉ずれ",
  "树冠叶片沙沙声"
 ],
 "Pine needle hush": [
  "솔잎을 스치는 소리",
  "松葉を渡る風音",
  "松针轻响"
 ],
 "Birch leaves": [
  "자작나무 잎",
  "白樺の葉",
  "桦树叶"
 ],
 "Palm fronds": [
  "야자 잎",
  "ヤシの葉",
  "棕榈叶"
 ],
 "Bamboo grove": [
  "대나무 숲",
  "竹林",
  "竹林"
 ],
 "Reed bed": [
  "갈대밭",
  "葦原",
  "芦苇丛"
 ],
 "Tall grass": [
  "키 큰 풀밭",
  "背の高い草",
  "高草丛"
 ],
 "Wheat field": [
  "밀밭",
  "小麦畑",
  "麦田"
 ],
 "Corn field": [
  "옥수수밭",
  "トウモロコシ畑",
  "玉米田"
 ],
 "Dry leaves moving": [
  "바람에 움직이는 마른 잎",
  "動く枯れ葉",
  "风动枯叶"
 ],
 "Old tree branches": [
  "오래된 나뭇가지",
  "老木の枝",
  "老树枝"
 ],
 "Rainforest vines": [
  "열대우림의 덩굴",
  "熱帯雨林のつる",
  "雨林藤蔓"
 ],
 "Dry scrub": [
  "마른 관목",
  "乾いた低木",
  "干燥灌木"
 ],
 "Moorland vegetation": [
  "황야의 풀과 관목",
  "荒野の草木",
  "荒原植被"
 ],
 "Snow-laden branches": [
  "눈이 쌓인 나뭇가지",
  "雪の積もった枝",
  "积雪树枝"
 ],
 "Dry seed pods": [
  "마른 씨앗 꼬투리",
  "乾いた種のさや",
  "干燥种荚"
 ],
 "Floating kelp": [
  "물에 떠 있는 해초",
  "浮かぶ海藻",
  "漂浮海藻"
 ],
 "Loose sand drift": [
  "흩날리는 모래",
  "流れる砂",
  "流动浮沙"
 ],
 "Windblown gravel grains": [
  "바람에 날리는 잔돌과 모래",
  "風に飛ばされる砂粒",
  "风吹砂砾"
 ],
 "Dripping forest canopy": [
  "숲의 잎에서 떨어지는 물",
  "樹冠から落ちるしずく",
  "林冠滴水"
 ],
 "Sparrows": [
  "참새",
  "スズメ",
  "麻雀"
 ],
 "Robins": [
  "유럽울새",
  "ヨーロッパコマドリ",
  "欧亚鸲"
 ],
 "Blackbirds": [
  "검은지빠귀",
  "クロウタドリ",
  "乌鸫"
 ],
 "Song thrushes": [
  "노래지빠귀",
  "ウタツグミ",
  "歌鸫"
 ],
 "Finches": [
  "되새류",
  "フィンチ類",
  "雀科小鸟"
 ],
 "Swallows": [
  "제비",
  "ツバメ",
  "燕子"
 ],
 "Swifts": [
  "칼새",
  "アマツバメ",
  "雨燕"
 ],
 "Skylarks": [
  "종달새",
  "ヒバリ",
  "云雀"
 ],
 "Nightingales": [
  "나이팅게일",
  "ナイチンゲール",
  "夜莺"
 ],
 "Cuckoos": [
  "뻐꾸기",
  "カッコウ",
  "杜鹃"
 ],
 "Woodpeckers": [
  "딱따구리",
  "キツツキ",
  "啄木鸟"
 ],
 "Crows": [
  "까마귀",
  "カラス",
  "乌鸦"
 ],
 "Ravens": [
  "큰까마귀",
  "ワタリガラス",
  "渡鸦"
 ],
 "Magpies": [
  "까치",
  "カササギ",
  "喜鹊"
 ],
 "Pigeons": [
  "비둘기",
  "ハト",
  "鸽子"
 ],
 "Doves": [
  "산비둘기",
  "キジバト",
  "斑鸠"
 ],
 "Seagulls": [
  "갈매기",
  "カモメ",
  "海鸥"
 ],
 "Terns": [
  "제비갈매기",
  "アジサシ",
  "燕鸥"
 ],
 "Ducks": [
  "오리",
  "カモ",
  "鸭子"
 ],
 "Geese": [
  "기러기",
  "ガン",
  "雁"
 ],
 "Cranes": [
  "두루미",
  "ツル",
  "鹤"
 ],
 "Herons": [
  "왜가리",
  "サギ",
  "苍鹭"
 ],
 "Owls": [
  "올빼미",
  "フクロウ",
  "猫头鹰"
 ],
 "Barn owls": [
  "가면올빼미",
  "メンフクロウ",
  "仓鸮"
 ],
 "Eagles": [
  "독수리류",
  "ワシ",
  "鹰"
 ],
 "Hawks": [
  "매류",
  "タカ",
  "隼鹰"
 ],
 "Parrots": [
  "앵무새",
  "オウム",
  "鹦鹉"
 ],
 "Hornbills": [
  "코뿔새",
  "サイチョウ",
  "犀鸟"
 ],
 "Penguin colony": [
  "펭귄 군락",
  "ペンギンの群生地",
  "企鹅群落"
 ],
 "Dawn bird chorus": [
  "새벽의 새소리 합창",
  "夜明けの鳥の合唱",
  "黎明鸟鸣合唱"
 ],
 "Field crickets": [
  "들판의 귀뚜라미",
  "野原のコオロギ",
  "田野蟋蟀"
 ],
 "Tree crickets": [
  "나무귀뚜라미",
  "樹上のコオロギ",
  "树蟋"
 ],
 "Katydids": [
  "여치",
  "キリギリス",
  "螽斯"
 ],
 "Summer cicadas": [
  "여름 매미",
  "夏のセミ",
  "夏蝉"
 ],
 "Evening cicadas": [
  "저녁 매미",
  "夕方のセミ",
  "暮蝉"
 ],
 "Honeybees": [
  "꿀벌",
  "ミツバチ",
  "蜜蜂"
 ],
 "Beehive": [
  "벌집",
  "ミツバチの巣",
  "蜂巢"
 ],
 "Bumblebees": [
  "뒤영벌",
  "マルハナバチ",
  "熊蜂"
 ],
 "Flies": [
  "파리",
  "ハエ",
  "苍蝇"
 ],
 "Mosquitoes": [
  "모기",
  "蚊",
  "蚊子"
 ],
 "Midge swarm": [
  "각다귀·깔따구 떼",
  "ユスリカの群れ",
  "摇蚊群"
 ],
 "Locust swarm": [
  "메뚜기 떼",
  "バッタの大群",
  "蝗虫群"
 ],
 "Flying beetles": [
  "날아다니는 딱정벌레",
  "飛ぶ甲虫",
  "飞行甲虫"
 ],
 "Dragonfly wings": [
  "잠자리 날갯짓",
  "トンボの羽音",
  "蜻蜓振翅"
 ],
 "Pond frogs": [
  "연못의 개구리",
  "池のカエル",
  "池塘蛙鸣"
 ],
 "Bullfrogs": [
  "황소개구리",
  "ウシガエル",
  "牛蛙"
 ],
 "Tree frogs": [
  "청개구리",
  "アマガエル",
  "树蛙"
 ],
 "Toads": [
  "두꺼비",
  "ヒキガエル",
  "蟾蜍"
 ],
 "Spring peepers": [
  "봄철 청개구리",
  "春の小型アマガエル",
  "春季小树蛙"
 ],
 "Wetland night chorus": [
  "습지의 밤 합창",
  "湿地の夜の合唱",
  "湿地夜间合唱"
 ],
 "Dogs in the neighborhood": [
  "동네의 개 짖는 소리",
  "近所の犬",
  "邻里犬吠"
 ],
 "Distant dog kennels": [
  "멀리 있는 개 사육장",
  "遠方の犬舎",
  "远处犬舍"
 ],
 "Cats nearby": [
  "가까이 있는 고양이",
  "近くの猫",
  "附近的猫"
 ],
 "Stable horses": [
  "마구간의 말",
  "厩舎の馬",
  "马厩中的马"
 ],
 "Cattle": [
  "소",
  "牛",
  "牛群"
 ],
 "Sheep": [
  "양",
  "羊",
  "绵羊"
 ],
 "Goats": [
  "염소",
  "ヤギ",
  "山羊"
 ],
 "Pigs": [
  "돼지",
  "豚",
  "猪"
 ],
 "Farmyard chickens": [
  "농가 마당의 닭",
  "農家の庭のニワトリ",
  "农家院中的鸡"
 ],
 "Roosters": [
  "수탉",
  "雄鶏",
  "公鸡"
 ],
 "Donkeys": [
  "당나귀",
  "ロバ",
  "驴"
 ],
 "Camels": [
  "낙타",
  "ラクダ",
  "骆驼"
 ],
 "Deer calls": [
  "사슴 울음",
  "鹿の鳴き声",
  "鹿鸣"
 ],
 "Elk bugles": [
  "엘크의 긴 울음",
  "エルクの長い鳴き声",
  "马鹿长鸣"
 ],
 "Wolves": [
  "늑대",
  "オオカミ",
  "狼"
 ],
 "Foxes": [
  "여우",
  "キツネ",
  "狐狸"
 ],
 "Bears": [
  "곰",
  "クマ",
  "熊"
 ],
 "Lions": [
  "사자",
  "ライオン",
  "狮子"
 ],
 "Hyenas": [
  "하이에나",
  "ハイエナ",
  "鬣狗"
 ],
 "Elephants": [
  "코끼리",
  "ゾウ",
  "大象"
 ],
 "Monkeys": [
  "원숭이",
  "サル",
  "猴子"
 ],
 "Great apes": [
  "대형 유인원",
  "大型類人猿",
  "大型类人猿"
 ],
 "Bats": [
  "박쥐",
  "コウモリ",
  "蝙蝠"
 ],
 "Seal colony": [
  "물범 무리",
  "アザラシの群れ",
  "海豹群"
 ],
 "Sea lions": [
  "바다사자",
  "アシカ",
  "海狮"
 ],
 "Whales underwater": [
  "물속 고래",
  "水中のクジラ",
  "水下鲸鱼"
 ],
 "Dolphins underwater": [
  "물속 돌고래",
  "水中のイルカ",
  "水下海豚"
 ],
 "Otters": [
  "수달",
  "カワウソ",
  "水獭"
 ],
 "Wild boar": [
  "멧돼지",
  "イノシシ",
  "野猪"
 ],
 "Reindeer herd": [
  "순록 무리",
  "トナカイの群れ",
  "驯鹿群"
 ],
 "Quiet farmyard": [
  "조용한 농장 마당",
  "静かな農場の庭",
  "安静的农家院落"
 ],
 "Pasture bells": [
  "목초지의 가축 방울",
  "牧草地の家畜の鈴",
  "牧场铃声"
 ],
 "Wooden windmill": [
  "나무 풍차",
  "木造の風車",
  "木制风车"
 ],
 "Rural water wheel": [
  "시골 물레방아",
  "田舎の水車",
  "乡间水车"
 ],
 "Irrigation channel": [
  "관개 수로",
  "灌漑用水路",
  "灌溉水渠"
 ],
 "Farm water pump": [
  "농장 양수기",
  "農場の揚水ポンプ",
  "农场水泵"
 ],
 "Distant tractor": [
  "멀리서 들리는 트랙터",
  "遠くのトラクター",
  "远处的拖拉机"
 ],
 "Harvest machinery": [
  "수확 기계",
  "収穫機械",
  "收割机械"
 ],
 "Greenhouse fans": [
  "온실 환풍기",
  "温室の換気扇",
  "温室风扇"
 ],
 "Barn room tone": [
  "헛간의 공간 소음",
  "納屋のルームトーン",
  "谷仓底噪"
 ],
 "Dairy equipment": [
  "낙농 설비",
  "酪農設備",
  "乳业设备"
 ],
 "Grain dryer": [
  "곡물 건조기",
  "穀物乾燥機",
  "谷物烘干机"
 ],
 "Orchard workers in the distance": [
  "멀리 있는 과수원 작업자들",
  "遠くの果樹園の作業員",
  "远处的果园工人"
 ],
 "Village well": [
  "마을 우물",
  "村の井戸",
  "村中水井"
 ],
 "Apiary ambience": [
  "양봉장의 주변 소리",
  "養蜂場の環境音",
  "蜂场环境声"
 ],
 "Rice paddy water": [
  "논의 물소리",
  "田んぼの水音",
  "稻田水声"
 ],
 "City street bed": [
  "도시 거리의 배경 소음",
  "街路の基調音",
  "城市街道底噪"
 ],
 "Busy avenue": [
  "분주한 대로",
  "にぎやかな大通り",
  "繁忙的大道"
 ],
 "Residential neighborhood": [
  "주택가",
  "住宅街",
  "住宅区"
 ],
 "Quiet urban alley": [
  "조용한 도시 골목",
  "静かな街の路地",
  "安静的城市小巷"
 ],
 "Town square": [
  "마을 광장",
  "街の広場",
  "城镇广场"
 ],
 "Open-air market": [
  "야외 시장",
  "青空市場",
  "露天市场"
 ],
 "Cafe crowd": [
  "카페의 사람들",
  "カフェの人々",
  "咖啡馆人群"
 ],
 "Restaurant crowd": [
  "식당의 사람들",
  "レストランの人々",
  "餐厅人群"
 ],
 "Library atmosphere": [
  "도서관의 주변 소리",
  "図書館の環境音",
  "图书馆氛围声"
 ],
 "Schoolyard in the distance": [
  "멀리 있는 학교 운동장",
  "遠くの校庭",
  "远处的学校操场"
 ],
 "Playground in the distance": [
  "멀리 있는 놀이터",
  "遠くの遊び場",
  "远处的游乐场"
 ],
 "Stadium crowd": [
  "경기장 관중",
  "スタジアムの観客",
  "体育场观众"
 ],
 "Public concourse": [
  "공공 통로·대합 공간",
  "公共のコンコース",
  "公共通行大厅"
 ],
 "Shopping mall": [
  "쇼핑몰",
  "ショッピングモール",
  "购物中心"
 ],
 "Hospital corridor": [
  "병원 복도",
  "病院の廊下",
  "医院走廊"
 ],
 "Office floor": [
  "사무실 층",
  "オフィスフロア",
  "办公楼层"
 ],
 "City rooftop": [
  "도시의 옥상",
  "街の屋上",
  "城市屋顶"
 ],
 "Construction district in the distance": [
  "멀리 있는 공사 구역",
  "遠くの工事区域",
  "远处的施工区"
 ],
 "Urban park": [
  "도시 공원",
  "都市の公園",
  "城市公园"
 ],
 "Nightlife street crowd": [
  "밤 유흥가의 사람들",
  "夜の繁華街の人々",
  "夜生活街区人群"
 ],
 "Queue of people": [
  "줄 서 있는 사람들",
  "順番待ちの人々",
  "排队人群"
 ],
 "Festival crowd": [
  "축제 인파",
  "祭りの人混み",
  "节庆人群"
 ],
 "Empty city at night": [
  "텅 빈 밤의 도시",
  "人のいない夜の街",
  "空荡的夜间城市"
 ],
 "Evacuation crowd in the distance": [
  "멀리 있는 대피 인파",
  "遠くの避難する人々",
  "远处的疏散人群"
 ],
 "Quiet room tone": [
  "조용한 방의 공간 소음",
  "静かな部屋のルームトーン",
  "安静房间底噪"
 ],
 "Building ventilation": [
  "건물 환기 설비",
  "建物の換気設備",
  "建筑通风"
 ],
 "Refrigerator hum": [
  "냉장고의 웅웅거림",
  "冷蔵庫の低い作動音",
  "冰箱嗡鸣"
 ],
 "Freezer room": [
  "냉동실",
  "冷凍室",
  "冷冻室"
 ],
 "Mechanical clock": [
  "기계식 시계",
  "機械式時計",
  "机械钟"
 ],
 "Large wall clock": [
  "큰 벽시계",
  "大きな掛け時計",
  "大型挂钟"
 ],
 "Water pipes": [
  "수도관",
  "水道管",
  "水管"
 ],
 "Heating radiator": [
  "난방 라디에이터",
  "暖房用ラジエーター",
  "暖气片"
 ],
 "Air conditioner": [
  "에어컨",
  "エアコン",
  "空调"
 ],
 "Electric fan": [
  "선풍기",
  "扇風機",
  "电风扇"
 ],
 "Computer fans": [
  "컴퓨터 팬",
  "パソコンの冷却ファン",
  "电脑风扇"
 ],
 "Projector ventilation": [
  "프로젝터 냉각 팬",
  "プロジェクターの冷却音",
  "投影仪通风"
 ],
 "Kitchen appliances": [
  "주방 가전",
  "キッチン家電",
  "厨房电器"
 ],
 "Laundry room": [
  "세탁실",
  "ランドリールーム",
  "洗衣房"
 ],
 "Quiet workroom": [
  "조용한 작업실",
  "静かな作業室",
  "安静的工作间"
 ],
 "Settling wooden house": [
  "삐걱이는 목조 주택",
  "きしむ木造の家",
  "木屋沉降吱响"
 ],
 "Old attic": [
  "오래된 다락방",
  "古い屋根裏",
  "老旧阁楼"
 ],
 "Basement equipment": [
  "지하실 설비",
  "地下室の設備",
  "地下室设备"
 ],
 "Diesel generator": [
  "디젤 발전기",
  "ディーゼル発電機",
  "柴油发电机"
 ],
 "Electrical transformer": [
  "변압기",
  "変圧器",
  "变压器"
 ],
 "Industrial turbine": [
  "산업용 터빈",
  "産業用タービン",
  "工业涡轮机"
 ],
 "Boiler room": [
  "보일러실",
  "ボイラー室",
  "锅炉房"
 ],
 "Industrial pump": [
  "산업용 펌프",
  "産業用ポンプ",
  "工业水泵"
 ],
 "Air compressor": [
  "공기 압축기",
  "空気圧縮機",
  "空气压缩机"
 ],
 "Factory floor": [
  "공장 작업장",
  "工場の作業場",
  "工厂车间"
 ],
 "Conveyor system": [
  "컨베이어 설비",
  "コンベヤー設備",
  "输送带系统"
 ],
 "Foundry furnace": [
  "주조 용광로",
  "鋳造炉",
  "铸造熔炉"
 ],
 "Steelworks in the distance": [
  "멀리 있는 제철소",
  "遠くの製鉄所",
  "远处的钢铁厂"
 ],
 "Sawmill in the distance": [
  "멀리 있는 제재소",
  "遠くの製材所",
  "远处的锯木厂"
 ],
 "Printing machinery": [
  "인쇄 기계",
  "印刷機械",
  "印刷机械"
 ],
 "Data center": [
  "데이터 센터",
  "データセンター",
  "数据中心"
 ],
 "Wind turbine array": [
  "풍력 발전기 단지",
  "風力発電機群",
  "风力发电机群"
 ],
 "Hydroelectric station": [
  "수력 발전소",
  "水力発電所",
  "水力发电站"
 ],
 "Power substation": [
  "변전소",
  "変電所",
  "变电站"
 ],
 "Offshore platform": [
  "해상 플랫폼",
  "海上プラットフォーム",
  "海上平台"
 ],
 "Refinery": [
  "정유 공장",
  "製油所",
  "炼油厂"
 ],
 "Mine ventilation": [
  "광산 환기 설비",
  "鉱山の換気設備",
  "矿井通风"
 ],
 "Heavy work-site machinery": [
  "작업 현장의 중장비",
  "作業現場の重機",
  "工地重型机械"
 ],
 "Road traffic": [
  "도로 교통",
  "道路交通",
  "道路交通"
 ],
 "Highway in the distance": [
  "멀리 있는 고속도로",
  "遠くの高速道路",
  "远处的高速公路"
 ],
 "Traffic under an overpass": [
  "고가도로 아래 교통",
  "高架下の交通",
  "高架桥下交通"
 ],
 "Tram network": [
  "노면전차 운행",
  "路面電車の運行",
  "有轨电车线路"
 ],
 "Distant trains": [
  "멀리서 들리는 기차",
  "遠くの列車",
  "远处列车"
 ],
 "Railway platform": [
  "철도 승강장",
  "鉄道のホーム",
  "火车站台"
 ],
 "Subway system": [
  "지하철",
  "地下鉄",
  "地铁系统"
 ],
 "Moving train interior": [
  "달리는 기차 안",
  "走行中の列車内",
  "行驶中的火车内部"
 ],
 "Moving metro interior": [
  "달리는 지하철 안",
  "走行中の地下鉄内",
  "行驶中的地铁内部"
 ],
 "Moving bus interior": [
  "달리는 버스 안",
  "走行中のバス内",
  "行驶中的公交车内部"
 ],
 "Moving car interior": [
  "달리는 자동차 안",
  "走行中の車内",
  "行驶中的汽车内部"
 ],
 "Distant trucks": [
  "멀리서 들리는 트럭",
  "遠くのトラック",
  "远处卡车"
 ],
 "Airport exterior": [
  "공항 외부",
  "空港の屋外",
  "机场外部"
 ],
 "Airport terminal": [
  "공항 터미널",
  "空港ターミナル",
  "机场航站楼"
 ],
 "Airliner cabin": [
  "여객기 기내",
  "旅客機の客室",
  "客机机舱"
 ],
 "Propeller aircraft cabin": [
  "프로펠러 항공기 기내",
  "プロペラ機の機内",
  "螺旋桨飞机机舱"
 ],
 "Distant helicopter": [
  "멀리서 들리는 헬리콥터",
  "遠くのヘリコプター",
  "远处直升机"
 ],
 "Working harbor": [
  "작업 중인 항구",
  "稼働中の港",
  "作业中的港口"
 ],
 "Ship engine room": [
  "선박 기관실",
  "船の機関室",
  "船舶机舱"
 ],
 "Underway ship deck": [
  "항해 중인 배의 갑판",
  "航行中の船の甲板",
  "航行中的船舶甲板"
 ],
 "Ferry cabin": [
  "페리 선실",
  "フェリーの船室",
  "渡轮船舱"
 ],
 "Small boat on water": [
  "물 위의 작은 배",
  "水上の小舟",
  "水面上的小船"
 ],
 "Ancient market": [
  "고대 시장",
  "古代の市場",
  "古代集市"
 ],
 "Medieval market": [
  "중세 시장",
  "中世の市場",
  "中世纪集市"
 ],
 "Roman street": [
  "고대 로마 거리",
  "古代ローマの通り",
  "古罗马街道"
 ],
 "Medieval street": [
  "중세 거리",
  "中世の通り",
  "中世纪街道"
 ],
 "Preindustrial village": [
  "산업화 이전의 마을",
  "産業化以前の村",
  "工业化前的村庄"
 ],
 "Blacksmith workshop": [
  "대장간",
  "鍛冶場",
  "铁匠铺"
 ],
 "Woodworking workshop": [
  "목공 작업장",
  "木工工房",
  "木工作坊"
 ],
 "Pottery workshop": [
  "도자기 작업장",
  "陶芸工房",
  "陶艺作坊"
 ],
 "Stone watermill": [
  "석조 물레방앗간",
  "石造りの水車小屋",
  "石砌水磨坊"
 ],
 "Weaving workshop": [
  "직조 작업장",
  "織物工房",
  "纺织作坊"
 ],
 "Horse-drawn traffic": [
  "마차 통행",
  "馬車の往来",
  "马车交通"
 ],
 "Historical stable": [
  "옛 시대의 마구간",
  "昔の厩舎",
  "历史时期的马厩"
 ],
 "Resting caravan": [
  "휴식 중인 대상 행렬",
  "休息中の隊商",
  "休整中的商队"
 ],
 "Sailing vessel": [
  "범선",
  "帆船",
  "帆船"
 ],
 "Ancient galley interior": [
  "고대 갤리선 내부",
  "古代ガレー船の内部",
  "古代桨帆船内部"
 ],
 "Castle courtyard": [
  "성 안뜰",
  "城の中庭",
  "城堡庭院"
 ],
 "Monastery courtyard": [
  "수도원 안뜰",
  "修道院の中庭",
  "修道院庭院"
 ],
 "Palace hall atmosphere": [
  "궁전 홀의 주변 소리",
  "宮殿の広間の環境音",
  "宫殿大厅氛围声"
 ],
 "Steam-era workshop": [
  "증기기관 시대 작업장",
  "蒸気機関時代の工房",
  "蒸汽时代作坊"
 ],
 "Steam railway in the distance": [
  "멀리서 들리는 증기기관차",
  "遠くの蒸気鉄道",
  "远处的蒸汽铁路"
 ],
 "Gaslit city street": [
  "가스등이 켜진 도시 거리",
  "ガス灯の街路",
  "煤气灯照明的城市街道"
 ],
 "Frontier settlement": [
  "변경 개척지",
  "辺境の開拓地",
  "边疆定居点"
 ],
 "Distant artillery": [
  "멀리서 들리는 포격",
  "遠くの砲撃",
  "远处炮火"
 ],
 "Distant bombardment": [
  "멀리서 들리는 폭격",
  "遠くの爆撃",
  "远处轰炸"
 ],
 "Far-off battlefront": [
  "아주 먼 전선",
  "はるか遠くの戦線",
  "遥远的战线"
 ],
 "Siege beyond city walls": [
  "성벽 밖의 공성전",
  "城壁の向こうの包囲戦",
  "城墙外的围城战"
 ],
 "Military camp": [
  "군사 야영지",
  "軍の野営地",
  "军事营地"
 ],
 "Ancient army camp": [
  "고대 군대 야영지",
  "古代軍の野営地",
  "古代军营"
 ],
 "Medieval encampment": [
  "중세 야영지",
  "中世の野営地",
  "中世纪营地"
 ],
 "Military fleet at anchor": [
  "정박 중인 함대",
  "停泊中の艦隊",
  "锚泊中的舰队"
 ],
 "Air-raid sirens": [
  "공습경보 사이렌",
  "空襲警報のサイレン",
  "空袭警报声"
 ],
 "Occupied bunker": [
  "병력이 머무는 벙커",
  "兵員がいる掩体壕",
  "驻有人员的地堡"
 ],
 "Distant trench-front ambience": [
  "멀리 있는 참호 전선의 주변 소리",
  "遠くの塹壕戦線の環境音",
  "远处战壕前线环境声"
 ],
 "War-damaged city": [
  "전쟁으로 파괴된 도시",
  "戦火で損壊した街",
  "战争受损城市"
 ],
 "Armored vehicles in the distance": [
  "멀리 있는 장갑차",
  "遠くの装甲車両",
  "远处装甲车辆"
 ],
 "Army on a distant road": [
  "먼 도로의 군대 행렬",
  "遠くの道を進む軍隊",
  "远处道路上的军队"
 ],
 "Naval battle far offshore": [
  "먼바다의 해전",
  "はるか沖の海戦",
  "远海海战"
 ],
 "Ceasefire aftermath": [
  "휴전 직후의 주변 소리",
  "停戦後の環境音",
  "停火后的环境声"
 ],
 "Life-support ventilation": [
  "생명유지 환기 장치",
  "生命維持の換気装置",
  "生命维持通风系统"
 ],
 "Pressurized airlock ambience": [
  "가압 에어록의 주변 소리",
  "加圧エアロックの環境音",
  "加压气闸环境声"
 ],
 "Spacecraft bridge equipment": [
  "우주선 함교 장비",
  "宇宙船のブリッジ機器",
  "航天器驾驶台设备"
 ],
 "Spacecraft corridor ventilation": [
  "우주선 복도 환기 장치",
  "宇宙船の通路の換気装置",
  "航天器走廊通风"
 ],
 "Reactor compartment": [
  "원자로 구획",
  "原子炉区画",
  "反应堆舱室"
 ],
 "Fusion plant equipment": [
  "핵융합 발전 설비",
  "核融合施設の設備",
  "聚变设施设备"
 ],
 "Coolant circulation": [
  "냉각수 순환",
  "冷却材の循環",
  "冷却剂循环"
 ],
 "Hull-borne vibration": [
  "선체를 타고 전해지는 진동",
  "船体を伝わる振動",
  "船体传导振动"
 ],
 "Rotating habitat machinery": [
  "회전 거주 구역의 기계 장치",
  "回転居住区の機械",
  "旋转居住区机械"
 ],
 "Docked station ambience": [
  "정박 중인 우주정거장의 주변 소리",
  "ドッキング中の宇宙ステーションの環境音",
  "对接空间站环境声"
 ],
 "Future hangar": [
  "미래의 격납고",
  "未来の格納庫",
  "未来机库"
 ],
 "Future computing bay": [
  "미래의 전산 구획",
  "未来のコンピューター区画",
  "未来计算舱室"
 ],
 "Robotics facility": [
  "로봇 시설",
  "ロボット施設",
  "机器人设施"
 ],
 "Maglev infrastructure": [
  "자기부상 교통 시설",
  "磁気浮上交通の設備",
  "磁悬浮基础设施"
 ],
 "Hydroponic habitat": [
  "수경재배 거주 구역",
  "水耕栽培の居住区",
  "水培居住区"
 ],
 "Cryogenic storage": [
  "극저온 저장 시설",
  "極低温貯蔵庫",
  "低温储存设施"
 ],
 "Future medical bay": [
  "미래의 의료 구획",
  "未来の医療区画",
  "未来医疗舱"
 ],
 "Terraforming machinery": [
  "테라포밍 장비",
  "テラフォーミング機械",
  "星球改造机械"
 ],
 "Offworld mining outpost": [
  "외계 행성 채굴 전초기지",
  "地球外の採掘前哨基地",
  "外星采矿前哨站"
 ],
 "Pressurized colony interior": [
  "가압 식민 거주지 내부",
  "加圧されたコロニーの内部",
  "加压殖民地内部"
 ],
 "Spacesuit life support": [
  "우주복 생명유지 장치",
  "宇宙服の生命維持装置",
  "宇航服生命维持系统"
 ],
 "Open communications channel": [
  "열려 있는 통신 채널",
  "開いた通信チャンネル",
  "开放的通信频道"
 ],
 "Damaged station ventilation": [
  "손상된 우주정거장 환기 장치",
  "損傷した宇宙ステーションの換気",
  "受损空间站通风"
 ],
 "Emergency power systems": [
  "비상 전력 장치",
  "非常用電源設備",
  "应急电力系统"
 ],
 "Deep-space low rumble": [
  "심우주의 낮은 울림",
  "深宇宙の低い響き",
  "深空低鸣"
 ],
 "Nebula currents": [
  "성운의 흐름",
  "星雲の流れ",
  "星云气流"
 ],
 "Stellar wind": [
  "항성풍",
  "恒星風",
  "恒星风"
 ],
 "Solar storm": [
  "태양 폭풍",
  "太陽嵐",
  "太阳风暴"
 ],
 "Black-hole environment": [
  "블랙홀 주변 환경",
  "ブラックホール周辺",
  "黑洞环境"
 ],
 "Wormhole atmosphere": [
  "웜홀 분위기",
  "ワームホールの雰囲気",
  "虫洞氛围"
 ],
 "Dimensional rift": [
  "차원 균열",
  "次元の裂け目",
  "维度裂隙"
 ],
 "Warp-field ambience": [
  "워프장의 주변 소리",
  "ワープ場の環境音",
  "曲速场环境声"
 ],
 "Hyperspace passage": [
  "초공간 이동",
  "超空間の航行",
  "超空间穿行"
 ],
 "Orbital conflict ambience": [
  "궤도 전투의 주변 소리",
  "軌道上の戦闘の環境音",
  "轨道冲突环境声"
 ],
 "Alien planet tremors": [
  "외계 행성의 지진 진동",
  "異星の地震",
  "外星行星震动"
 ],
 "Alien atmospheric wind": [
  "외계 행성의 대기 바람",
  "異星の大気の風",
  "外星大气风声"
 ],
 "Resonant crystal landscape": [
  "공명하는 수정 지대",
  "共鳴する水晶の地形",
  "共鸣水晶地貌"
 ],
 "Alien fungal forest": [
  "외계 균류 숲",
  "異星の菌類の森",
  "外星真菌森林"
 ],
 "Alien aerial creatures": [
  "외계 비행 생물",
  "異星の空飛ぶ生物",
  "外星飞行生物"
 ],
 "Alien insect swarm": [
  "외계 곤충 떼",
  "異星の昆虫の群れ",
  "外星虫群"
 ],
 "Alien tidal coast": [
  "외계 행성의 조석 해안",
  "異星の潮汐海岸",
  "外星潮汐海岸"
 ],
 "Gas-giant cloud storm": [
  "가스 행성 구름 폭풍",
  "巨大ガス惑星の雲の嵐",
  "气态巨行星云层风暴"
 ],
 "Meteor-storm atmosphere": [
  "유성 폭풍 분위기",
  "流星嵐の雰囲気",
  "流星风暴氛围"
 ],
 "Derelict spacecraft": [
  "버려진 우주선",
  "遺棄された宇宙船",
  "废弃航天器"
 ],
 "Ancient alien machinery": [
  "고대 외계 기계",
  "古代の異星の機械",
  "古代外星机械"
 ],
 "Alien energy field": [
  "외계 에너지장",
  "異星のエネルギー場",
  "外星能量场"
 ],
 "Wind and air": [
  "바람·공기",
  "風・空気",
  "风与空气"
 ],
 "Rain, snow and hail": [
  "비·눈·우박",
  "雨・雪・雹",
  "雨、雪与冰雹"
 ],
 "Thunderstorms and typhoons": [
  "뇌우·태풍",
  "雷雨・台風",
  "雷暴与台风"
 ],
 "Water, coasts and ice": [
  "물·해안·얼음",
  "水・海岸・氷",
  "水、海岸与冰"
 ],
 "Disasters, geology and fire": [
  "재난·지질·불",
  "災害・地質・火",
  "灾害、地质与火"
 ],
 "Landscapes and vegetation": [
  "지형·식생",
  "地形・植生",
  "景观与植被"
 ],
 "Birds": [
  "새",
  "鳥",
  "鸟类"
 ],
 "Insects and amphibians": [
  "곤충·양서류",
  "昆虫・両生類",
  "昆虫与两栖动物"
 ],
 "Animals": [
  "동물",
  "動物",
  "动物"
 ],
 "Farms and countryside": [
  "농장·시골",
  "農場・田舎",
  "农场与乡村"
 ],
 "Cities, crowds and public places": [
  "도시·군중·공공장소",
  "都市・群衆・公共の場所",
  "城市、人群与公共场所"
 ],
 "Everyday interiors": [
  "일상 실내 공간",
  "日常の室内",
  "日常室内"
 ],
 "Industry and energy": [
  "산업·에너지",
  "産業・エネルギー",
  "工业与能源"
 ],
 "Transport and harbors": [
  "교통·항구",
  "交通・港",
  "交通与港口"
 ],
 "Historical daily life": [
  "과거의 일상",
  "昔の日常生活",
  "历史日常生活"
 ],
 "Distant conflict and military camps": [
  "먼 전쟁·군사 야영지",
  "遠くの戦闘・軍の野営地",
  "远处冲突与军营"
 ],
 "Future habitats and equipment": [
  "미래 거주지·장비",
  "未来の居住地・設備",
  "未来居住地与设备"
 ],
 "Cinematic space and alien worlds": [
  "영화적 우주·외계 세계",
  "映画的な宇宙・異星世界",
  "电影感太空与外星世界"
 ],
 "Outdoor listening spaces": [
  "야외 청취 공간",
  "屋外の聴取空間",
  "室外聆听空间"
 ],
 "Small interiors": [
  "작은 실내 공간",
  "小さな室内",
  "小型室内空间"
 ],
 "Large interiors": [
  "큰 실내 공간",
  "広い室内",
  "大型室内空间"
 ],
 "Stone and underground spaces": [
  "석조·지하 공간",
  "石造り・地下の空間",
  "石砌与地下空间"
 ],
 "Metal and future spaces": [
  "금속·미래 공간",
  "金属・未来の空間",
  "金属与未来空间"
 ],
 "Open outdoors": [
  "탁 트인 야외",
  "開けた屋外",
  "开阔室外"
 ],
 "Sheltered forest": [
  "바람이 가려지는 숲",
  "風を遮る森",
  "有遮蔽的森林"
 ],
 "Outdoor courtyard": [
  "야외 안뜰",
  "屋外の中庭",
  "室外庭院"
 ],
 "Rock canyon": [
  "바위 협곡",
  "岩の峡谷",
  "岩石峡谷"
 ],
 "Snow-covered landscape": [
  "눈 덮인 풍경",
  "雪に覆われた風景",
  "积雪景观"
 ],
 "Narrow city street": [
  "좁은 도시 거리",
  "狭い街路",
  "狭窄城市街道"
 ],
 "Furnished room": [
  "가구가 있는 방",
  "家具のある部屋",
  "有家具的房间"
 ],
 "Bedroom": [
  "침실",
  "寝室",
  "卧室"
 ],
 "Bare small room": [
  "비어 있는 작은 방",
  "何もない小さな部屋",
  "空置小房间"
 ],
 "Tiled kitchen": [
  "타일 주방",
  "タイル張りの台所",
  "瓷砖厨房"
 ],
 "Tiled bathroom": [
  "타일 욕실",
  "タイル張りの浴室",
  "瓷砖浴室"
 ],
 "Fabric-lined closet": [
  "천으로 둘러싸인 옷장",
  "布に囲まれた収納空間",
  "织物内衬衣柜"
 ],
 "Small office": [
  "작은 사무실",
  "小さなオフィス",
  "小型办公室"
 ],
 "Wooden cabin": [
  "목조 오두막",
  "木造の小屋",
  "木制小屋"
 ],
 "Empty warehouse": [
  "빈 창고",
  "空の倉庫",
  "空仓库"
 ],
 "Aircraft hangar": [
  "항공기 격납고",
  "航空機の格納庫",
  "飞机机库"
 ],
 "Station hall": [
  "역 대합실",
  "駅のホール",
  "车站大厅"
 ],
 "Indoor arena": [
  "실내 경기장",
  "屋内アリーナ",
  "室内体育场"
 ],
 "Shopping atrium": [
  "쇼핑몰 아트리움",
  "商業施設の吹き抜け",
  "购物中心中庭"
 ],
 "Theater auditorium": [
  "극장 객석 공간",
  "劇場の客席",
  "剧院观众厅"
 ],
 "Glass atrium": [
  "유리 아트리움",
  "ガラス張りの吹き抜け",
  "玻璃中庭"
 ],
 "Library reading hall": [
  "도서관 열람실",
  "図書館の閲覧室",
  "图书馆阅览大厅"
 ],
 "Stone church": [
  "석조 교회",
  "石造りの教会",
  "石砌教堂"
 ],
 "Cathedral": [
  "대성당",
  "大聖堂",
  "大教堂"
 ],
 "Castle chamber": [
  "성 안의 방",
  "城の部屋",
  "城堡内室"
 ],
 "Natural cave": [
  "자연 동굴",
  "自然の洞窟",
  "天然洞穴"
 ],
 "Narrow tunnel": [
  "좁은 터널",
  "狭いトンネル",
  "狭窄隧道"
 ],
 "Subway tunnel": [
  "지하철 터널",
  "地下鉄のトンネル",
  "地铁隧道"
 ],
 "Concrete bunker": [
  "콘크리트 벙커",
  "コンクリートの掩体壕",
  "混凝土地堡"
 ],
 "Catacombs": [
  "지하 묘지",
  "地下墓地",
  "地下墓穴"
 ],
 "Spacecraft cockpit": [
  "우주선 조종실",
  "宇宙船の操縦室",
  "航天器驾驶舱"
 ],
 "Metal spacecraft corridor": [
  "금속 우주선 복도",
  "宇宙船の金属製通路",
  "金属航天器走廊"
 ],
 "Metal engine room": [
  "금속 기관실",
  "金属製の機関室",
  "金属机舱"
 ],
 "Spacecraft cargo hold": [
  "우주선 화물칸",
  "宇宙船の貨物室",
  "航天器货舱"
 ],
 "Pressurized habitat": [
  "가압 거주 구역",
  "加圧居住区",
  "加压居住区"
 ],
 "Airlock chamber": [
  "에어록 구획",
  "エアロック室",
  "气闸舱室"
 ],
 "Direct / same space": [
  "직접 전달·같은 공간",
  "直接・同じ空間",
  "直接传声／同一空间"
 ],
 "Through an open window": [
  "열린 창문을 통해",
  "開いた窓越し",
  "通过打开的窗户"
 ],
 "Through a closed window": [
  "닫힌 창문을 통해",
  "閉じた窓越し",
  "通过关闭的窗户"
 ],
 "Through a wall or door": [
  "벽이나 문을 통해",
  "壁や扉越し",
  "穿过墙壁或门"
 ],
 "Through the structure": [
  "구조물을 타고 전달",
  "構造体を伝わる",
  "通过结构传导"
 ],
 "Underwater transmission": [
  "물속에서 전달",
  "水中で伝わる",
  "水下传声"
 ],
 "Inside a helmet": [
  "헬멧 안에서",
  "ヘルメット内",
  "头盔内部"
 ],
 "Through radio communications": [
  "무선 통신을 통해",
  "無線通信越し",
  "通过无线电通信"
 ],
 "Dawn in the woods": [
  "새벽의 숲",
  "夜明けの森",
  "黎明林间"
 ],
 "Sunny woodland afternoon": [
  "맑은 오후의 숲",
  "晴れた午後の森",
  "晴朗午后的林地"
 ],
 "Forest at night": [
  "밤의 숲",
  "夜の森",
  "夜间森林"
 ],
 "Autumn woodland": [
  "가을 숲",
  "秋の森",
  "秋日林地"
 ],
 "Snow-covered forest": [
  "눈 덮인 숲",
  "雪に覆われた森",
  "积雪森林"
 ],
 "Tropical forest by day": [
  "낮의 열대림",
  "昼の熱帯林",
  "白天的热带森林"
 ],
 "Tropical forest at night": [
  "밤의 열대림",
  "夜の熱帯林",
  "夜间热带森林"
 ],
 "Summer meadow by day": [
  "한낮의 여름 초원",
  "昼の夏の草原",
  "夏日白天的草地"
 ],
 "Summer meadow at night": [
  "밤의 여름 초원",
  "夜の夏の草原",
  "夏夜草地"
 ],
 "Wetland at dawn": [
  "새벽의 습지",
  "夜明けの湿地",
  "黎明湿地"
 ],
 "Wetland at night": [
  "밤의 습지",
  "夜の湿地",
  "夜间湿地"
 ],
 "Calm lake morning": [
  "고요한 아침의 호수",
  "穏やかな朝の湖",
  "平静的湖畔清晨"
 ],
 "River valley": [
  "강이 흐르는 계곡",
  "川の流れる谷",
  "河谷"
 ],
 "Mountain stream": [
  "산속 개울",
  "山の小川",
  "山间溪流"
 ],
 "Waterfall gorge": [
  "폭포 협곡",
  "滝のある峡谷",
  "瀑布峡谷"
 ],
 "Calm daytime beach": [
  "잔잔한 낮의 해변",
  "穏やかな昼の浜辺",
  "平静的日间海滩"
 ],
 "Rocky coast": [
  "바위 해안",
  "岩場の海岸",
  "岩石海岸"
 ],
 "Storm-battered coast": [
  "폭풍이 몰아치는 해안",
  "嵐にさらされる海岸",
  "风暴侵袭的海岸"
 ],
 "Polar coastline": [
  "극지 해안",
  "極地の海岸線",
  "极地海岸线"
 ],
 "Desert in daylight": [
  "낮의 사막",
  "昼の砂漠",
  "白昼沙漠"
 ],
 "Desert sandstorm": [
  "사막의 모래폭풍",
  "砂漠の砂嵐",
  "沙漠沙尘暴"
 ],
 "Windswept moor": [
  "바람 부는 황야",
  "風の吹きすさぶ荒野",
  "狂风掠过的荒原"
 ],
 "Mountain blizzard": [
  "산악 눈보라",
  "山の吹雪",
  "山区暴风雪"
 ],
 "Farm at dawn": [
  "새벽의 농장",
  "夜明けの農場",
  "黎明农场"
 ],
 "Farm at midday": [
  "한낮의 농장",
  "真昼の農場",
  "正午农场"
 ],
 "Quiet mountain pasture": [
  "조용한 산악 목초지",
  "静かな山の牧草地",
  "安静的山地牧场"
 ],
 "Summer rice paddies": [
  "여름 논",
  "夏の田んぼ",
  "夏季稻田"
 ],
 "Preindustrial village by day": [
  "산업화 이전 마을의 낮",
  "産業化以前の村の昼",
  "工业化前村庄的白天"
 ],
 "Medieval market square": [
  "중세 시장 광장",
  "中世の市場広場",
  "中世纪集市广场"
 ],
 "Ancient stone-paved street": [
  "고대 돌포장 거리",
  "古代の石畳の通り",
  "古代石铺街道"
 ],
 "Medieval forge": [
  "중세 대장간",
  "中世の鍛冶場",
  "中世纪锻造坊"
 ],
 "Old watermill": [
  "오래된 물레방앗간",
  "古い水車小屋",
  "古老水磨坊"
 ],
 "Wooden sailing vessel": [
  "목조 범선",
  "木造の帆船",
  "木制帆船"
 ],
 "Steam-era city": [
  "증기기관 시대 도시",
  "蒸気機関時代の街",
  "蒸汽时代城市"
 ],
 "Modern city by day": [
  "현대 도시의 낮",
  "現代都市の昼",
  "现代城市的白天"
 ],
 "Quiet city at night": [
  "조용한 밤의 도시",
  "静かな夜の街",
  "安静的夜间城市"
 ],
 "Busy modern market": [
  "분주한 현대 시장",
  "にぎやかな現代の市場",
  "繁忙的现代市场"
 ],
 "Afternoon cafe": [
  "오후의 카페",
  "午後のカフェ",
  "午后咖啡馆"
 ],
 "Quiet reading hall": [
  "조용한 열람실",
  "静かな閲覧室",
  "安静的阅览大厅"
 ],
 "Train journey": [
  "기차 여행",
  "列車の旅",
  "火车旅程"
 ],
 "Working harbor at noon": [
  "한낮에 작업 중인 항구",
  "真昼の稼働中の港",
  "正午作业中的港口"
 ],
 "Industrial factory floor": [
  "산업 공장 작업장",
  "工場の生産現場",
  "工业工厂车间"
 ],
 "Rain outside a quiet room": [
  "조용한 방 밖의 비",
  "静かな部屋の外の雨",
  "安静房间外的雨声"
 ],
 "Typhoon outside a cabin": [
  "오두막 밖의 태풍",
  "小屋の外の台風",
  "小屋外的台风"
 ],
 "Flooded subway": [
  "침수된 지하철",
  "浸水した地下鉄",
  "被淹的地铁"
 ],
 "City after an earthquake": [
  "지진이 지나간 도시",
  "地震後の街",
  "地震后的城市"
 ],
 "Wildfire beyond the ridge": [
  "능선 너머의 산불",
  "尾根の向こうの山火事",
  "山脊另一侧的山火"
 ],
 "Volcanic plain": [
  "화산 평원",
  "火山平原",
  "火山平原"
 ],
 "Medieval siege in the distance": [
  "멀리 벌어지는 중세 공성전",
  "遠くの中世の包囲戦",
  "远处的中世纪围城战"
 ],
 "Bunker during distant conflict": [
  "먼 전투 중 벙커 내부",
  "遠くで戦闘が続く中の掩体壕",
  "远处交战时的地堡"
 ],
 "Pressurized spacecraft bridge": [
  "가압 우주선 함교",
  "加圧された宇宙船のブリッジ",
  "加压航天器驾驶台"
 ],
 "Orbital hydroponic garden": [
  "궤도상의 수경재배 정원",
  "軌道上の水耕栽培庭園",
  "轨道水培花园"
 ],
 "Damaged orbital station": [
  "손상된 궤도 정거장",
  "損傷した軌道ステーション",
  "受损轨道空间站"
 ],
 "Alien world at night": [
  "밤의 외계 세계",
  "夜の異星世界",
  "夜间外星世界"
 ],
 "Cinematic cosmic disaster": [
  "영화적인 우주 재난",
  "映画的な宇宙災害",
  "电影感宇宙灾难"
 ]
};

export const promptComposersKo = Object.fromEntries(Object.entries(entries).map(([key, values]) => [key, values[0]]));
export const promptComposersJa = Object.fromEntries(Object.entries(entries).map(([key, values]) => [key, values[1]]));
export const promptComposersZh = Object.fromEntries(Object.entries(entries).map(([key, values]) => [key, values[2]]));
