import { uiLocale } from "./i18n.js";
import { st } from "./sheet-locales.js";

const TEXT = {
  "Eyedropper": ["스포이드", "スポイト", "吸管"],
  "Hex color": ["색상 코드", "カラーコード", "颜色代码"],
  "Hue": ["색조", "色相", "色相"],
  "Shade palette": ["색상 팔레트", "カラーパレット", "调色板"],
  "Click the photo to pick a color.": ["사진에서 원하는 색을 클릭하세요.", "写真をクリックして色を選択します。", "点击照片选取颜色。"],
  "Could not pick a color from this photo.": ["이 사진에서 색을 가져오지 못했어요.", "この写真から色を取得できませんでした。", "无法从此照片取色。"],
  "Crop": ["자르기", "切り抜き", "裁剪"],
  "Brush": ["브러시", "ブラシ", "画笔"],
  "Eraser": ["지우개", "消しゴム", "橡皮擦"],
  "Brush size": ["브러시 크기", "ブラシサイズ", "画笔大小"],
  "Brush color": ["브러시 색", "ブラシの色", "画笔颜色"],
  "Clear brush strokes": ["칠한 흔적 모두 지우기", "ブラシ跡をすべて消去", "清除所有笔迹"],
  "Photo tools": ["사진 편집 도구", "写真編集ツール", "照片编辑工具"],
  "Zoom out": ["축소", "縮小", "缩小"],
  "Zoom in": ["확대", "拡大", "放大"],
  "Could not save the edited photo.": ["편집한 사진을 저장하지 못했어요.", "編集した写真を保存できませんでした。", "无法保存编辑后的照片。"],
  "Change expression": ["표정 교체", "表情を変更", "替换表情"],
  "Use only the facial expression. This takes priority over the main sheet expression setting.": ["참조 사진의 표정만 적용해요. 기본 시트 표정 설정보다 우선해요.", "表情だけを反映し、メインシートの表情設定より優先します。", "仅应用表情，优先于主设定图的表情设置。"],
  "Example: brows slightly raised, lips relaxed": ["예시 · 눈썹 살짝 올리고 입술은 편하게", "例：眉を少し上げ、唇は自然に", "示例：眉毛微抬，双唇放松"],
  "Expression changes become available after ComfyUI loads the updated sheet backend.": ["ComfyUI가 업데이트된 시트 백엔드를 불러오면 표정 교체를 사용할 수 있어요.", "ComfyUIが更新版を読み込むと表情を変更できます。", "ComfyUI 加载更新后即可替换表情。"],
  "Edit reference photo": ["사진 편집", "参照写真を編集", "编辑参考照片"],
  "Cancel sheet work": ["작업 취소", "作業をキャンセル", "取消任务"],
  "1 sheet waiting": ["1장 대기 중", "1枚待機中", "1张等待中"],
  "{n} sheets waiting": ["{n}장 대기 중", "{n}枚待機中", "{n}张等待中"],
  "Delete sheet: {name}": ["시트 삭제 · {name}", "シートを削除 · {name}", "删除设定图 · {name}"],
  "Press again to delete sheet: {name}": ["한 번 더 눌러 시트 삭제 · {name}", "もう一度押すと削除 · {name}", "再次按下删除 · {name}"],
  "Sheet deleted.": ["시트를 삭제했어요.", "シートを削除しました。", "已删除设定图。"],
  "Sheet removed from history. Its PNG files were kept.": ["결과 목록에서 시트를 지웠어요. PNG 파일은 보관했어요.", "履歴からシートを削除しました。PNGは保持しました。", "已从记录移除设定图，PNG 文件已保留。"],
  "Reference photo": ["참조 사진", "参照写真", "参考照片"],
  "Sheet workspace": ["시트 편집 단계", "シート作成手順", "设定图工作区"],
  "Sheet settings": ["시트 설정", "シート設定", "设定图设置"],
  "← Back to list": ["← 목록으로", "← 一覧に戻る", "← 返回列表"],
  "Results": ["결과", "結果", "结果"],
  "Saved sheets": ["저장된 시트", "保存したシート", "已保存的设定图"],
  "Loading saved sheets…": ["저장된 시트 확인 중…", "保存したシートを確認中…", "正在检查已保存的设定图…"],
  "Saved sheet files unavailable: {n}": ["파일이 확인되지 않은 시트 작업 {n}개", "ファイルを確認できないシート作業 {n} 件", "有 {n} 个设定图任务的文件无法确认"],
  "Loading image models…": ["이미지 모델 불러오는 중…", "画像モデルを読み込み中…", "正在加载图像模型…"],
  "The H3 Image sheet backend is unavailable in this ComfyUI session.": ["현재 ComfyUI 세션에서 H3 Image 시트 실행 기능을 사용할 수 없습니다.", "この ComfyUI セッションでは H3 Image シートを実行できません。", "当前 ComfyUI 会话不支持运行 H3 Image 设定图。"],
  "H3 Image sheet generation is unavailable.": ["H3 Image 시트를 생성할 수 없습니다.", "H3 Image シートを生成できません。", "无法生成 H3 Image 设定图。"],
  "Choose one reference photo.": ["참조 사진을 한 장만 선택하세요.", "参照写真を1枚選んでください。", "请选择一张参考照片。"],
  "Choose an image file.": ["이미지 파일을 선택하세요.", "画像ファイルを選んでください。", "请选择图像文件。"],
  "Uploading reference photo…": ["참조 사진 업로드 중…", "参照写真をアップロード中…", "正在上传参考照片…"],
  "Drop one reference photo": ["참조 사진 한 장을 끌어 놓으세요", "参照写真を1枚ドロップ", "拖放一张参考照片"],
  "Choose a clear photo with one person.": ["인물이 한 명만 선명하게 보이는 사진을 사용하세요.", "人物が1人はっきり写っている写真を選んでください。", "请选择清楚拍到一人的照片。"],
  "Keep the original image as the identity reference for every view.": ["모든 시점에서 이 사진을 인물의 기준으로 사용합니다.", "すべての視点でこの写真を人物の参照に使います。", "所有视角均以这张照片作为人物参考。"],
  "Choose photo": ["사진 선택", "写真を選択", "选择照片"],
  "Replace photo": ["사진 교체", "写真を差し替え", "更换照片"],
  "Upload photo": ["사진 업로드", "写真をアップロード", "上传照片"],
  "Crop or rotate": ["자르기·회전", "切り抜き・回転", "裁剪或旋转"],
  "Remove photo": ["사진 제거", "写真を取り除く", "移除照片"],
  "Photo padding (px)": ["사진 여백 (px)", "写真の余白 (px)", "照片留白 (px)"],
  "PreStage initial image": ["프리스테이지 초기 이미지", "プリステージの初期画像", "预演初始图像"],
  "From PreStage or cast": ["프리스테이지·출연진에서 선택", "プリステージ・出演者から選択", "从预演或演员中选择"],
  "Choose an existing photo": ["등록된 사진 선택", "登録済みの写真を選択", "选择已登记的照片"],
  "Next: sheet settings": ["다음 · 시트 설정", "次へ · シート設定", "下一步 · 设定图设置"],
  "Four-view sheet": ["네 방향 시트", "4方向シート", "四视图设定图"],
  "Framing": ["인물 구도", "フレーミング", "人物取景"],
  "Follow reference photo": ["원본 사진 구도 따르기", "参照写真の構図に従う", "使用参考照片构图"],
  "Head to toe": ["머리부터 발끝까지", "頭からつま先まで", "全身入镜"],
  "Sheet resolution": ["시트 해상도", "シート解像度", "设定图分辨率"],
  "View proportions": ["칸 가로세로 비율", "コマの縦横比", "画格宽高比"],
  "Short": ["가로 여유", "横にゆとり", "横向宽松"],
  "Regular": ["기본", "標準", "标准"],
  "Tall": ["세로 여유", "縦にゆとり", "纵向宽松"],
  "Background": ["배경", "背景", "背景"],
  "Plain white by default": ["비워 두면 흰 배경", "未入力なら白背景", "留空使用纯白背景"],
  "Changes from reference": ["바꿀 내용", "変更する内容", "要修改的内容"],
  "Change references": ["변경 참조", "変更参照", "修改参考"],
  "Change references · {n}": ["변경 참조 · {n}개", "変更参照 · {n}件", "修改参考 · {n}项"],
  "Replace outfit": ["의상 교체", "衣装を変更", "更换服装"],
  "Change body shape": ["체형 교체", "体型を変更", "调整体型"],
  "Change pose": ["포즈 교체", "ポーズを変更", "更换姿势"],
  "Props and weapons": ["소품·무기", "小道具・武器", "道具与武器"],
  "Use only the clothes in this image.": ["사진 속 의상만 참고합니다.", "写真の衣装だけを参照します。", "仅参考照片中的服装。"],
  "Use only the build and body proportions.": ["체격과 신체 비율만 참고합니다.", "体格と体の比率だけを参照します。", "仅参考体格和身体比例。"],
  "Use only the stance and limb positions.": ["자세와 팔다리 위치만 참고합니다.", "姿勢と手足の位置だけを参照します。", "仅参考姿势及手脚位置。"],
  "Use only the object’s appearance and scale.": ["물건의 모양과 크기만 참고합니다.", "物の形と大きさだけを参照します。", "仅参考物品的外形和大小。"],
  "Outfit coverage": ["교체 범위", "変更する範囲", "更换范围"],
  "Entire outfit": ["전체 의상", "衣装全体", "整套服装"],
  "Top only": ["상의만", "上半身の衣装", "仅上衣"],
  "Bottom only": ["하의만", "下半身の衣装", "仅下装"],
  "Prop placement": ["소품 위치", "小道具の位置", "道具位置"],
  "Right hand": ["오른손", "右手", "右手"],
  "Left hand": ["왼손", "左手", "左手"],
  "Right hip": ["오른쪽 허리", "腰の右側", "右腰"],
  "Left hip": ["왼쪽 허리", "腰の左側", "左腰"],
  "On the back": ["등에 메기", "背中に背負う", "背在身后"],
  "Keep photo appearance where no change is specified.": ["지정한 부분만 바꾸고 나머지는 기준 사진을 따라요.", "指定した部分を変更し、残りは参照写真に合わせます。", "仅修改指定部分，其余以参考照片为准。"],
  "Attached images": ["모델에 보내는 이미지", "モデルに送る画像", "发送给模型的图像"],
  "Change notes": ["항목별 프롬프트", "項目別プロンプト", "项目提示词"],
  "Describe the clothing to use": ["예시 · 검은 가죽 재킷, 지퍼는 열어 두기", "例 · 黒い革ジャン、ジッパーは開けたまま", "例如 · 黑色皮夹克，拉链敞开"],
  "Describe the build and proportions": ["예시 · 어깨는 조금 넓게, 체격은 그대로", "例 · 体格はそのまま、肩幅を少し広く", "例如 · 保持体格，肩略宽"],
  "Describe the stance and limb positions": ["예시 · 한쪽 다리에 체중을 싣고 팔은 편하게", "例 · 片足に重心を置き、腕は自然に下ろす", "例如 · 重心放在一条腿上，双臂自然放松"],
  "Describe the object and how to carry it": ["예시 · 낡은 갈색 가방, 끈은 짧게", "例 · 使い込んだ茶色のバッグ、短いストラップ", "例如 · 有磨损的棕色挎包，短肩带"],
  "Open a project to add a photo.": ["사진을 추가하려면 프로젝트를 여세요.", "写真を追加するにはプロジェクトを開いてください。", "请打开项目后添加照片。"],
  "No change is set for this role.": ["이 항목에 지정한 변경이 없어요.", "この項目の変更は未設定です。", "尚未设置此项修改。"],
  "The outfit change reference could not be read. Pick the image again.": ["의상 참조 이미지를 읽을 수 없어요. 사진을 다시 선택하세요.", "衣装の参照画像を読み込めません。写真を選び直してください。", "无法读取服装参考图像。请重新选择照片。"],
  "The body change reference could not be read. Pick the image again.": ["체형 참조 이미지를 읽을 수 없어요. 사진을 다시 선택하세요.", "体型の参照画像を読み込めません。写真を選び直してください。", "无法读取体型参考图像。请重新选择照片。"],
  "The pose change reference could not be read. Pick the image again.": ["포즈 참조 이미지를 읽을 수 없어요. 사진을 다시 선택하세요.", "ポーズの参照画像を読み込めません。写真を選び直してください。", "无法读取姿势参考图像。请重新选择照片。"],
  "The prop change reference could not be read. Pick the image again.": ["소품 참조 이미지를 읽을 수 없어요. 사진을 다시 선택하세요.", "小道具の参照画像を読み込めません。写真を選び直してください。", "无法读取道具参考图像。请重新选择照片。"],
  "For example, a black swimsuit and slightly broader shoulders": ["예시 · 검정 수영복, 어깨는 조금 넓게", "例 · 黒い水着、少し広めの肩", "例如 · 黑色泳衣，肩膀略宽"],
  "Shown across all views. Leave blank to keep the reference appearance.": ["모든 각도에 적용해요. 비워 두면 사진 속 모습을 유지해요.", "すべての角度に適用します。未入力なら参照写真の外見を保ちます。", "适用于所有角度。留空则保留参考照片中的外观。"],
  "These settings need the updated sheet backend.": ["업데이트된 시트 기능이 로드된 뒤 사용할 수 있어요.", "更新後のシート機能が読み込まれると使えます。", "加载更新后的设定图功能后即可使用。"],
  "Details outside the photo": ["사진에 안 보이는 부분", "写真に写っていない部分", "照片中未显示的细节"],
  "For example, blue jeans and white sneakers": ["예시 · 청바지와 흰 운동화", "例 · 青いジーンズと白いスニーカー", "例如 · 蓝色牛仔裤和白色运动鞋"],
  "With head-to-toe framing, unseen clothing and shoes are inferred.": ["전신을 선택하면 보이지 않는 옷과 신발을 모델이 추정합니다.", "全身を選ぶと、写っていない衣服や靴をモデルが補います。", "选择全身时，模型会推断未显示的衣着与鞋子。"],
  "Faces and output": ["얼굴과 파일", "顔と出力", "面部和输出"],
  "Face close-ups": ["얼굴 클로즈업", "顔のクローズアップ", "面部特写"],
  "Four angles": ["네 가지 각도", "4つの角度", "四个角度"],
  "Four expressions": ["네 가지 표정", "4つの表情", "四种表情"],
  "Expression {n}": ["표정 {n}", "表情 {n}", "表情 {n}"],
  "Save each view": ["방향별 PNG 저장", "各方向を個別に保存", "分别保存各视角 PNG"],
  "Include source photo in presentation": ["비교용 합성본에 원본 사진 포함", "比較用シートに元の写真を含める", "在展示图中包含原始照片"],
  "Sampling": ["생성 설정", "生成設定", "生成设置"],
  "Generation mode": ["생성 모드", "生成モード", "生成模式"],
  "Standard": ["표준", "標準", "标准"],
  "Standard · 6 steps": ["표준 · 6스텝", "標準 · 6ステップ", "标准 · 6 步"],
  "Fast pDMD · 2 steps": ["빠른 pDMD · 2스텝", "高速 pDMD · 2ステップ", "快速 pDMD · 2 步"],
  "Grain cleanup": ["잔입자 완화", "粒状ノイズ軽減", "颗粒降噪"],
  "Original recommendation · 6 steps · Euler · CFG 1": ["원본 권장 · 6스텝 · Euler · CFG 1", "元の推奨設定 · 6 ステップ · Euler · CFG 1", "原工作流推荐 · 6 步 · Euler · CFG 1"],
  "The original workflow uses official image sigmas.": ["원본 워크플로우는 공식 이미지 시그마를 사용해요.", "元のワークフローは公式画像シグマを使用します。", "原工作流使用官方图像 Sigma。"],
  "8-step LCM grain cleanup needs the updated sheet backend.": ["8스텝·LCM의 잔입자 완화는 업데이트된 시트 백엔드에서 사용할 수 있어요.", "8 ステップの LCM で粒状ノイズを軽減するには、更新済みのシートバックエンドが必要です。", "8 步 LCM 颗粒降噪需要更新后的工作表后端。"],
  "Grain cleanup requires 6 steps, Euler, CFG 1 and official sigmas.": ["잔입자 완화는 6스텝·Euler·CFG 1·공식 시그마에서 적용돼요.", "粒状ノイズ軽減は6ステップ、Euler、CFG 1、公式シグマで適用します。", "颗粒降噪适用于 6 步、Euler、CFG 1 和官方 Sigma。"],
  "Selecting a cleanup level applies {n} steps, Euler, and CFG 1. Your sigma setting is kept.": ["완화 강도를 선택하면 {n}스텝·Euler·CFG 1을 함께 적용해요. 시그마 설정은 유지해요.", "軽減の強さを選ぶと {n} ステップ、Euler、CFG 1 を適用します。シグマ設定は維持します。", "选择降噪强度会应用 {n} 步、Euler 和 CFG 1，并保留当前 Sigma 设置。"],
  "Grain cleanup is paused with these sampling settings.": ["현재 생성 설정에서는 잔입자 완화가 대기 중이에요.", "現在の生成設定では粒状ノイズ軽減は待機中です。", "当前生成设置下，颗粒降噪处于待用状态。"],
  "Light": ["약하게", "弱", "轻"],
  "Medium": ["중간", "中", "中"],
  "Strong": ["강하게", "強", "强"],
  "Seed (blank for random)": ["시드 (비우면 무작위)", "シード (空欄でランダム)", "种子（留空则随机）"],
  "Fast mode needs compatible H3 Image weights and the pDMD LoRA. Grain cleanup applies in Standard mode.": ["빠른 모드는 호환 H3 Image 모델과 pDMD LoRA를 사용합니다. 잔입자 완화는 표준 모드에서 적용됩니다.", "高速モードは対応 H3 Image モデルと pDMD LoRA が必要です。粒状ノイズ軽減は標準モードで使えます。", "快速模式需要兼容的 H3 Image 模型与 pDMD LoRA。颗粒降噪适用于标准模式。"],
  "Image VAE": ["이미지 VAE", "画像 VAE", "图像 VAE"],
  "Choose a model": ["모델 선택", "モデルを選択", "选择模型"],
  "Effective model prompt": ["모델에 보낼 프롬프트", "モデルに送るプロンプト", "发送给模型的提示词"],
  "Open after choosing a photo to see the exact prompts and dimensions.": ["사진을 고른 뒤 실제 프롬프트와 크기를 확인하세요.", "写真を選ぶと、実際のプロンプトと寸法を確認できます。", "选择照片后可查看实际提示词和尺寸。"],
  "Loading prompt…": ["프롬프트 불러오는 중…", "プロンプトを読み込み中…", "正在加载提示词…"],
  "Faces": ["얼굴", "顔", "面部"],
  "The sheet job did not return a queue receipt.": ["시트 작업의 대기열 번호를 받지 못했습니다.", "シート作成のキュー番号が返されませんでした。", "未收到设定图任务的队列编号。"],
  "Clean character sheet": ["기본 캐릭터 시트", "キャラクターシート", "人物设定图"],
  "Presentation sheet": ["비교용 합성본", "比較用シート", "展示合成图"],
  "Individual view": ["개별 뷰", "個別ビュー", "单独视图"],
  "Front": ["정면", "正面", "正面"],
  "Three-quarter": ["사선", "斜め", "四分之三侧面"],
  "Side profile": ["정측면", "真横", "正侧面"],
  "Back": ["후면", "背面", "背面"],
  "Save PNG…": ["PNG 저장…", "PNG を保存…", "保存 PNG…"],
  "Save sheet PNG": ["시트 PNG 저장", "シート PNG を保存", "保存设定图 PNG"],
  "Refresh prompt": ["프롬프트 갱신", "プロンプトを更新", "刷新提示词"],
  "Sheet LoRAs": ["시트 LoRA", "シート用 LoRA", "设定图 LoRA"],
  "Manage LoRAs": ["LoRA 관리", "LoRA を管理", "管理 LoRA"],
  "{n} applied": ["{n}개 적용", "{n}件適用中", "已应用 {n} 个"],
  "choose installed sheet LoRAs and valid strengths": ["시트 LoRA 파일이 설치되어 있는지 확인하고, 강도를 −100~100 사이로 설정하세요.", "シート用 LoRA がインストールされていることを確認し、強度を −100〜100 に設定してください。", "请确认设定图 LoRA 已安装，并将强度设在 −100 到 100 之间。"],
  "Use Fast mode to apply the pDMD LoRA.": ["pDMD LoRA는 빠른 모드에서 사용하세요.", "pDMD LoRAは高速モードで使用してください。", "请在快速模式下使用 pDMD LoRA。"],
  "A sheet can use up to 32 LoRAs.": ["시트에는 LoRA를 최대 32개까지 추가할 수 있어요.", "1枚のシートに最大32個のLoRAを追加できます。", "每张设定图最多可添加 32 个 LoRA。"],
  "Direction preset": ["방향 프리셋", "方向プリセット", "视角预设"],
  "Sheet layout": ["시트 구성", "シート構成", "设定图布局"],
  "Sheet preview": ["시트 미리보기", "シートプレビュー", "设定图预览"],
  "Close-up turnaround": ["클로즈업 · 정면·반측면·뒷면", "顔の特写 · 正面・斜め・背面", "特写 · 正面、斜侧面、背面"],
  "Portrait · frontal face close-up": ["세로형 · 정면 얼굴 클로즈업", "縦型 · 正面の顔のクローズアップ", "竖版 · 正面面部特写"],
  "One front-facing face fills a vertical 2:3 frame.": ["2:3 세로 화면을 인물 한 명의 정면 얼굴로 채웁니다.", "2:3 の縦画面いっぱいに一人の正面の顔を配置します。", "一张正面面部特写填满 2:3 的竖幅画面。"],
  "Front, three-quarter and rear close-ups of the head and shoulders.": ["정면·45도 반측면·뒷면을 머리부터 어깨까지 세 칸에 배치합니다.", "頭から肩までの正面・45度斜め・背面を3コマに並べます。", "三格分别呈现头肩的正面、45 度斜侧面和背面特写。"],
  "Facial expression": ["표정", "表情", "表情"],
  "Expression target": ["표정 적용 위치", "表情の適用先", "表情应用位置"],
  "Expression source": ["표정 입력 방식", "表情の入力方法", "表情输入方式"],
  "Preset or text": ["프리셋·직접 입력", "プリセット・直接入力", "预设或输入"],
  "Match photo expression": ["사진 표정 따라하기", "写真の表情を再現", "模仿照片表情"],
  "Expression reference photo": ["표정 참조 사진", "表情の参照写真", "表情参考照片"],
  "Expression photo {n}": ["표정 사진 {n}", "表情写真 {n}", "表情照片 {n}"],
  "Use only the expression of the face in this photo.": ["사진의 눈·눈썹·입 표정만 참고해요.", "写真の目・眉・口の表情だけを参照します。", "仅参考照片中的眼睛、眉毛与嘴部表情。"],
  "The sheet expression photo could not be read. Pick the image again.": ["표정 참조 사진을 읽을 수 없어요. 다시 선택하세요.", "表情の参照写真を読み込めません。写真を選び直してください。", "无法读取表情参考照片。请重新选择。"],
  "Expression slots": ["표정 칸", "表情コマ", "表情画格"],
  "Expression preset": ["표정 프리셋", "表情プリセット", "表情预设"],
  "Expression prompt": ["표정 프롬프트", "表情プロンプト", "表情提示词"],
  "Choose an expression preset": ["표정 프리셋 선택", "表情プリセットを選択", "选择表情预设"],
  "Enter an expression prompt": ["예시 · 눈썹을 살짝 올리고 입술은 편안하게", "例 · 眉を少し上げ、唇の力を抜く", "例如 · 眉毛微扬，嘴唇放松"],
  "Keep the reference expression": ["기준 사진의 표정 유지", "参照写真の表情を維持", "保留参考照片的表情"],
  "Use one expression wherever the face is visible in the main sheet.": ["기본 시트에서 얼굴이 보이는 모든 각도에 적용해요.", "基本シートで顔が見える全方向に適用します。", "应用于基础设定图中所有看得见脸部的角度。"],
  "Default expression": ["이 칸의 기본 표정", "このコマの既定の表情", "此画格的默认表情"],
  "Eyes and mouth": ["눈·입", "目と口", "眼睛与嘴部"],
  "Eyes closed": ["눈 감기", "目を閉じる", "闭眼"],
  "Lips parted": ["입술 살짝 벌리기", "唇を少し開く", "嘴唇微张"],
  "Crying": ["울음", "泣く", "哭泣"],
  "Laugh": ["웃음", "笑う", "大笑"],
  "Pout": ["입 삐죽", "口をとがらせる", "噘嘴"],
  "Wink": ["윙크", "ウィンク", "眨一只眼"],
  "Wide-eyed surprise": ["눈을 크게 뜬 놀람", "目を見開いた驚き", "瞪大眼睛的惊讶"],
  "Save expressions": ["저장", "保存", "保存"],
  "Use expression row": ["표정 줄 적용", "表情行を適用", "应用表情行"],
  "These four expressions are used in the expression face row, from left to right.": ["표정 네 가지를 얼굴 줄에 왼쪽부터 배치해요.", "表情行に4つの表情を左から並べます。", "四种表情将从左到右排列在表情行。"],
  "Sheet generation preview": ["생성 미리보기", "生成プレビュー", "生成预览"],
  "Generate a sheet to see its preview here.": ["시트를 생성하면 여기에 미리보기가 표시돼요.", "シートを生成すると、ここにプレビューが表示されます。", "生成设定图后将在此处显示预览。"],
  "Waiting for the first preview…": ["첫 미리보기를 기다리는 중…", "最初のプレビューを待機中…", "正在等待第一张预览…"],
  "Finishing sheet…": ["시트 저장 중…", "シートを保存中…", "正在保存设定图…"],
  "Sheet complete": ["생성 완료", "生成完了", "生成完成"],
  "Sheet generation failed": ["시트 생성 실패", "シートの生成に失敗", "设定图生成失败"],
  "HostBuffer.read_file_slice failed": ["모델 파일을 읽는 중 오류가 났어요. 모델이 저장된 드라이브를 확인하세요.", "モデルファイルの読み込み中にエラーが発生しました。保存先のドライブを確認してください。", "读取模型文件时出错。请检查模型所在的驱动器。"],
  "Generation time": ["생성 시간", "生成時間", "生成用时"],
  "Total generation time": ["총 생성 시간", "合計生成時間", "总生成用时"],
  "Not recorded": ["기록 없음", "記録なし", "无记录"],
  "Custom expression": ["직접 입력", "直接入力", "自定义"],
  "Expression slots: {n}": ["{n}칸", "{n}コマ", "{n}格"],
  "Expression photos: {n}": ["사진 {n}개", "写真 {n}枚", "照片 {n}张"],
  "{path} — double-click to view": ["{path} · 더블클릭하여 크게 보기", "{path} · ダブルクリックで拡大", "{path} · 双击放大"],
  "Open results": ["결과 보기", "結果を見る", "查看结果"],
  "Layout example": ["설정에 따른 배치 예시", "設定に応じた配置見本", "按当前设置显示布局示意"],
  "Registered photos": ["등록된 사진", "登録済みの写真", "已登记照片"],
  "Layout preview": ["배치 예시", "配置プレビュー", "布局示意"],
  "Preview layout": ["배치 예시", "配置プレビュー", "布局示意"],
  "Output layout preview": ["결과 배치 예시", "出力配置プレビュー", "输出布局示意"],
  "Classic four views": ["기본 네 방향", "基本の4方向", "经典四视图"],
  "Both profiles": ["좌우 정측면", "左右の真横", "左右正侧面"],
  "Three front angles": ["정면과 좌우 사선", "正面と左右斜め", "正面与左右斜视"],
  "Six-view turnaround": ["두 줄 여섯 방향", "2段の6方向", "两行六视图"],
  "Wide turnaround": ["가로형 · 정면·측면·후면", "横長 · 正面・真横・背面", "横版 · 正面、侧面、背面"],
  "Wide front angles": ["가로형 · 정면·사선·측면", "横長 · 正面・斜め・真横", "横版 · 正面、斜视、侧面"],
  "Large close-up, front, profile and back in a 16:9 sheet.": ["16:9 시트에 큰 얼굴과 정면·정측면·후면 전신을 배치합니다.", "16:9のシートに大きな顔と正面・真横・背面の全身を配置します。", "在 16:9 设定图中排列大幅面部特写及正面、侧面、背面的全身图。"],
  "Large close-up, front, three-quarter and profile in a 3:2 sheet.": ["3:2 시트에 큰 얼굴과 정면·사선·정측면 전신을 배치합니다.", "3:2のシートに大きな顔と正面・斜め・真横の全身を配置します。", "在 3:2 设定图中排列大幅面部特写及正面、斜视、侧面的全身图。"],
  "Close-up position": ["얼굴 클로즈업 위치", "顔のクローズアップ位置", "面部特写位置"],
  "Close-up on the left": ["왼쪽 배치", "左にクローズアップ", "特写在左侧"],
  "Close-up on the right": ["오른쪽 배치", "右にクローズアップ", "特写在右侧"],
  "Face close-up": ["얼굴 클로즈업", "顔のクローズアップ", "面部特写"],
  "Face": ["얼굴", "顔", "面部"],
  "Full body in all three views": ["세 방향 전신", "3方向すべて全身", "三个视角都展示全身"],
  "Three-quarter left": ["왼쪽 사선", "左斜め", "左斜视"],
  "Three-quarter right": ["오른쪽 사선", "右斜め", "右斜视"],
  "Left three-quarter": ["왼쪽 사선", "左斜め", "左斜视"],
  "Right three-quarter": ["오른쪽 사선", "右斜め", "右斜视"],
  "Left profile": ["왼쪽 정측면", "左の真横", "左正侧面"],
  "Right profile": ["오른쪽 정측면", "右の真横", "右正侧面"],
  "L ¾": ["좌사선", "左斜", "左斜"],
  "R ¾": ["우사선", "右斜", "右斜"],
  "L side": ["좌측", "左側", "左侧"],
  "R side": ["우측", "右側", "右侧"],
  "Front, left three-quarter, left profile and back.": ["정면·왼쪽 사선·왼쪽 정측면·후면.", "正面・左斜め・左の真横・背面。", "正面、左斜视、左侧面和背面。"],
  "Compare both sides, including details that may differ from left to right.": ["좌우의 옷, 특징, 비대칭 요소를 비교하기 좋습니다.", "衣装や左右非対称の特徴を比較できます。", "便于比较左右服装与不对称细节。"],
  "Front and both three-quarter angles, for face and costume reference.": ["정면과 좌우 사선으로 얼굴과 의상을 확인합니다.", "正面と左右斜めから顔や衣装を確認できます。", "从正面和左右斜视检查面部与服装。"],
  "A two-row turnaround with the front, back and both sides.": ["정면·후면과 좌우 사선·정측면을 두 줄로 배치합니다.", "正面・背面・左右の斜めと真横を2段に並べます。", "两行排列正面、背面与左右斜视和侧面。"],
  "Keep the visible range of the reference photo.": ["원본 사진에 보이는 범위에 맞춥니다.", "元の写真に写っている範囲に合わせます。", "沿用参考照片的可见范围。"],
  "Include the feet. Missing details are inferred.": ["발끝까지 표시하고 보이지 않는 부분은 추정합니다.", "つま先まで含め、写っていない部分は補います。", "包含脚部并推断未显示的细节。"],
  "Panel proportions": ["칸 가로세로 비율", "コマの縦横比", "画格宽高比"],
  "Panel width to height": ["칸 가로 대 세로", "コマの横対縦", "画格宽比高"],
  "Panel width to height · 1:{ratio}": ["칸 가로 대 세로 · 1:{ratio}", "コマの横対縦 · 1:{ratio}", "画格宽比高 · 1:{ratio}"],
  "Wider panel": ["가로 여유", "横にゆとり", "横向宽松"],
  "Standard panel": ["기본 비율", "標準比率", "标准比例"],
  "Narrower panel": ["세로 여유", "縦にゆとり", "纵向宽松"],
  "Quick layout check": ["배치를 빠르게 확인", "配置をすばやく確認", "快速检查布局"],
  "More detail": ["세부 표현을 더 선명하게", "より細かく描写", "增加细节"],
  "Highest sheet resolution": ["선택 가능한 가장 큰 시트", "選択できる最大サイズ", "可选的最高分辨率"],
  "Neutral": ["무표정", "無表情", "中性"],
  "Smile": ["미소", "笑顔", "微笑"],
  "Surprised": ["놀람", "驚き", "惊讶"],
  "Frown": ["찡그림", "しかめ顔", "皱眉"],
  "Face strip": ["얼굴 줄", "顔の列", "面部特写行"],
  "Face row": ["얼굴 줄", "顔の列", "面部特写行"],
  "Face row type": ["얼굴 줄 구성", "顔の列の種類", "面部特写行类型"],
  "No face row": ["얼굴 줄 없음", "顔の列なし", "不添加面部特写行"],
  "Four face angles": ["얼굴 네 각도", "顔の4方向", "面部四视角"],
  "Save the direction sheet by itself.": ["방향 시트만 생성합니다.", "方向シートのみ生成します。", "仅生成视角设定图。"],
  "Front, three-quarter, side and back of the head.": ["머리를 정면·사선·정측면·후면으로 보여줍니다.", "頭部の正面・斜め・真横・背面を描きます。", "展示头部正面、斜视、侧面和背面。"],
  "All four faces look forward with different expressions.": ["네 얼굴이 모두 정면을 바라보며 표정만 달라집니다.", "4枚とも正面で表情だけが変わります。", "四张脸均为正面，仅改变表情。"],
  "Output files": ["저장 파일", "保存ファイル", "保存文件"],
  "Main sheet": ["기본 시트", "基本シート", "基础设定图"],
  "Character sheet": ["캐릭터 시트", "キャラクターシート", "角色设定图"],
  "Main sheet is always saved as PNG.": ["기본 시트는 항상 PNG로 저장합니다.", "基本シートは常にPNGで保存します。", "基础设定图始终保存为 PNG。"],
  "Individual PNGs": ["방향별 PNG", "方向別PNG", "各视角 PNG"],
  "Save panels separately": ["방향별 저장", "方向ごとに保存", "分别保存各画格"],
  "No extra panel files": ["개별 파일 없음", "個別ファイルなし", "不保存单独文件"],
  "Save one PNG per direction when the boundaries are clear.": ["칸 경계가 뚜렷하면 방향마다 PNG를 저장합니다.", "境界が明確な場合、方向ごとにPNGを保存します。", "边界清晰时，为每个视角保存单独的 PNG。"],
  "Save the close-up and each full-body view as separate PNGs.": ["얼굴 클로즈업과 전신 각 방향을 개별 PNG로 저장합니다.", "顔のクローズアップと全身の各方向を個別のPNGに保存します。", "将面部特写和每个全身视角分别保存为 PNG。"],
  "Comparison with original": ["원본 비교용 합성본", "元の写真との比較用", "与原始照片对照"],
  "With source photo": ["원본 사진 포함", "元の写真を含める", "包含原始照片"],
  "Without source photo": ["원본 사진 없이", "元の写真なし", "不包含原始照片"],
  "Place the original photo on the left of a separate comparison PNG.": ["별도 비교 PNG 왼쪽에 원본 사진을 배치합니다.", "比較用PNGの左側に元の写真を置きます。", "将原始照片放在单独对照 PNG 的左侧。"],
  "The regular H3 Image schedule.": ["H3 Image 기본 생성 방식입니다.", "H3 Imageの標準スケジュールです。", "使用 H3 Image 的标准调度。"],
  "Uses compatible weights and the pDMD LoRA.": ["호환 모델과 pDMD LoRA를 사용합니다.", "対応モデルとpDMD LoRAを使います。", "使用兼容模型与 pDMD LoRA。"],
  "Keep the original texture.": ["원래의 질감을 유지합니다.", "元の質感を保ちます。", "保留原有纹理。"],
  "Soften light speckling.": ["작은 입자를 가볍게 완화합니다.", "細かな粒状感を軽く抑えます。", "轻微淡化细小颗粒。"],
  "Reduce visible grain.": ["눈에 띄는 입자를 줄입니다.", "目立つ粒状感を抑えます。", "减少明显颗粒。"],
  "Apply the strongest cleanup.": ["입자를 가장 강하게 완화합니다.", "最も強い粒状ノイズ軽減を適用します。", "应用最强的降颗粒处理。"],
  "H3 Image weights for the character sheet.": ["캐릭터 시트를 생성하는 H3 Image 모델입니다.", "キャラクターシートを生成するH3 Imageモデルです。", "生成角色设定图的 H3 Image 模型。"],
  "Reads the prompts and reference photos.": ["프롬프트와 참조 사진을 읽습니다.", "プロンプトと参照写真を読み取ります。", "读取提示词与参考照片。"],
  "Decodes the generated image.": ["생성 결과를 이미지로 변환합니다.", "生成結果を画像に戻します。", "将结果解码为图像。"],
  "Required for Fast pDMD mode.": ["빠른 pDMD 모드에 필요합니다.", "高速pDMDモードに必要です。", "快速 pDMD 模式必需。"],
  "This preset becomes available after ComfyUI loads the updated sheet backend.": ["ComfyUI가 새 시트 코드를 불러오면 이 프리셋으로 생성할 수 있습니다.", "ComfyUIが新しいシート処理を読み込むと生成に使えます。", "ComfyUI 加载新的设定图后端后即可使用该预设。"],
  "What the model reads": ["모델이 읽는 문장", "モデルが読む文", "模型读取的提示词"],
  "Copy prompt": ["프롬프트 복사", "プロンプトをコピー", "复制提示词"],
  "Prompt copied": ["프롬프트를 복사했습니다.", "プロンプトをコピーしました。", "已复制提示词。"],
  "Could not copy prompt": ["프롬프트를 복사하지 못했습니다.", "プロンプトをコピーできませんでした。", "未能复制提示词。"],
  "The views could not be separated confidently. The complete sheet was saved.": ["방향별 경계가 불분명해 완성 시트를 저장했습니다.", "各方向の境界が不明瞭なため、完成シートを保存しました。", "各视角边界不明确，已保存完整设定图。"],
  "Some saved sheet files are missing or have changed.": ["일부 시트 파일이 없거나 변경되었습니다.", "一部のシートファイルが見つからないか変更されています。", "部分已保存的设定图文件缺失或已更改。"],
  "Sheet only": ["기본 시트만", "基本シートのみ", "仅基础设定图"],
  "Sheet and separate views": ["기본 시트 + 방향별 PNG", "基本シート＋各方向のPNG", "基础设定图 + 各视角 PNG"],
  "Original photo alongside": ["원본 사진을 왼쪽에 배치", "左に元の写真を配置", "左侧放置原始照片"],
  "Choose an option": ["옵션 선택", "オプションを選択", "选择选项"],
  "No matching options": ["일치하는 옵션이 없습니다.", "一致するオプションがありません。", "没有匹配选项。"],
  "Find an option": ["옵션 검색", "オプションを検索", "搜索选项"],
  "Previous": ["이전", "前へ", "上一页"],
  "Next": ["다음", "次へ", "下一页"],
  "Model file": ["모델 파일", "モデルファイル", "模型文件"],
};

export function imageSheetText(text, params) {
  const locales = { ko: 0, ja: 1, zh: 2 };
  const translated = TEXT[text]?.[locales[uiLocale()]] ?? st(text);
  return params ? translated.replace(/\{(\w+)\}/g, (match, key) =>
    Object.hasOwn(params, key) ? params[key] ?? match : match) : translated;
}

const CSS = `
.mmc-image-sheet-overlay {
  --sheet-bg: var(--mmc-float,#19191b);
  --sheet-section: var(--mmc-surface,#202023);
  --sheet-line: var(--mmc-line,#39393e);
  --sheet-text: var(--mmc-text,#eee);
  --sheet-muted: var(--mmc-dim,#aaa);
  --sheet-accent: var(--mmc-accent,#e9a64b);
  color: var(--sheet-text);
  font-size: calc(12px * var(--mmc-type,1));
  line-height: 1.42;
  padding: 12px;
}

.mmc-image-sheet-overlay :is(.mmc-sheet-room,.mmc-sheet-small,.mmc-sheet-choice-dialog,.mmc-sheet-photo-menu,.mmc-sheet-prompt-menu) {
  background: var(--sheet-bg);
  border: 1px solid var(--sheet-line);
  border-radius: 16px;
  box-shadow: 0 24px 72px #0007;
  font: inherit;
  box-sizing: border-box;
}

.mmc-overlay.mmc-image-sheet-overlay:has(> .mmc-sheet-room) {
  box-sizing: border-box;
  padding: clamp(6px,1vmin,12px);
}
.mmc-image-sheet-overlay .mmc-sheet-room {
  width: 100%;
  height: 100%;
  min-width: 0;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.mmc-image-sheet-overlay .mmc-sheet-head,.mmc-image-sheet-overlay .mmc-sheet-foot {
  display: flex;
  gap: 9px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
}

.mmc-image-sheet-overlay .mmc-sheet-head {
  border-bottom: 1px solid var(--sheet-line);
}

.mmc-image-sheet-overlay .mmc-sheet-foot {
  border-top: 1px solid var(--sheet-line);
  flex-wrap: wrap;
}

.mmc-image-sheet-overlay .mmc-sheet-title {
  display: flex;
  gap: 9px;
  align-items: center;
}

.mmc-image-sheet-overlay .mmc-sheet-title h2,.mmc-image-sheet-overlay .mmc-sheet-title p,.mmc-image-sheet-overlay h3 {
  margin: 0;
}

.mmc-image-sheet-overlay .mmc-sheet-title h2 {
  font-size: 1.2em;
}

.mmc-image-sheet-overlay h3 { font-size: 1.08em; }

.mmc-image-sheet-overlay .mmc-sheet-title p,.mmc-image-sheet-overlay .mmc-sheet-note {
  color: var(--sheet-muted);
  font-size: .86em;
  line-height: 1.45;
  margin: .25em 0 0;
}

.mmc-image-sheet-overlay .mmc-sheet-glyph {
  display: grid;
  place-items: center;
  width: 31px;
  height: 31px;
  border-radius: 8px;
  color: var(--sheet-accent);
  background: color-mix(in srgb,var(--sheet-accent) 15%,transparent);
}

.mmc-image-sheet-overlay .mmc-sheet-tabs {
  display: flex;
  gap: 6px;
  padding: 6px 16px;
  border-bottom: 1px solid var(--sheet-line);
  flex-wrap: wrap;
}

.mmc-image-sheet-overlay .mmc-sheet-tab,.mmc-image-sheet-overlay .mmc-sheet-button {
  font: inherit;
  color: inherit;
  background: transparent;
  border: 1px solid var(--sheet-line);
  border-radius: 999px;
  padding: 5px 10px;
  cursor: pointer;
  line-height: 1.35;
}

.mmc-image-sheet-overlay .mmc-sheet-tab {
  border-color: transparent;
  color: var(--sheet-muted);
}

.mmc-image-sheet-overlay .mmc-sheet-tab[aria-current=page],.mmc-image-sheet-overlay .mmc-sheet-button:hover:not(:disabled) {
  color: var(--sheet-accent);
  border-color: color-mix(in srgb,var(--sheet-accent) 55%,var(--sheet-line));
  background: color-mix(in srgb,var(--sheet-accent) 12%,transparent);
}

.mmc-image-sheet-overlay .mmc-sheet-button.primary {
  color: #17120a;
  border-color: var(--sheet-accent);
  background: var(--sheet-accent);
  font-weight: 600;
}

.mmc-image-sheet-overlay .mmc-sheet-button.primary:hover:not(:disabled) {
  color: #17120a;
  background: color-mix(in srgb,var(--sheet-accent) 84%,white);
}

.mmc-image-sheet-overlay .mmc-sheet-button:disabled {
  cursor: default;
  opacity: .48;
}

.mmc-image-sheet-overlay .mmc-sheet-body {
  flex: 1;
  padding: 12px 16px;
  overflow: auto;
  overscroll-behavior: contain;
  min-height: 0;
}

.mmc-image-sheet-overlay .mmc-sheet-status {
  min-width: 0;
  flex: 1 1 160px;
  overflow-wrap: anywhere;
  color: var(--sheet-muted);
  font-size: .9em;
}

.mmc-image-sheet-overlay .mmc-sheet-error {
  color: var(--mmc-error,#f69089);
  overflow-wrap: anywhere;
  margin: 0;
}

.mmc-image-sheet-overlay .mmc-sheet-warn {
  color: var(--sheet-accent);
  font-size: .9em;
  margin: 0;
}

.mmc-image-sheet-overlay .mmc-sheet-buttons {
  display: flex;
  gap: 7px;
  align-items: center;
  flex-wrap: wrap;
}

.mmc-image-sheet-overlay .mmc-sheet-photo {
  display: grid;
  height: 100%;
  grid-template-rows: minmax(0,1fr);
  grid-template-columns: minmax(0,1.3fr) minmax(0,1fr);
  gap: 14px;
}

.mmc-image-sheet-overlay .mmc-sheet-photo-preview,.mmc-image-sheet-overlay .mmc-sheet-empty {
  background: var(--sheet-section);
  min-height: 225px;
  aspect-ratio: 1.7;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
  padding: 12px;
  box-sizing: border-box;
  border: 1px dashed var(--sheet-line);
  border-radius: 12px;
  color: var(--sheet-muted);
  overflow: hidden;
}

.mmc-image-sheet-overlay .mmc-sheet-photo-preview.has-photo {
  border-style: solid;
  padding: 0;
}
.mmc-image-sheet-overlay .mmc-sheet-photo-preview {
  aspect-ratio: auto;
  min-width: 0;
  min-height: 0;
}

.mmc-image-sheet-overlay .mmc-sheet-photo-preview.dragging {
  border-color: var(--sheet-accent);
  background: color-mix(in srgb,var(--sheet-accent) 14%,var(--sheet-section));
}

.mmc-image-sheet-overlay .mmc-sheet-photo-preview img {
  max-width: 100%;
  max-height: 100%;
  width: auto;
  height: auto;
  min-height: 0;
  object-fit: contain;
}

.mmc-image-sheet-overlay .mmc-sheet-photo-options {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
  justify-content: center;
}

.mmc-image-sheet-overlay .mmc-sheet-photo-options>.mmc-sheet-field {
  width: 100%;
}

.mmc-image-sheet-overlay .mmc-sheet-settings-grid {
  display: grid;
  grid-template-columns: minmax(0,1fr) minmax(0,1.12fr) minmax(0,1.08fr);
  gap: 12px;
  align-items: start;
}

.mmc-image-sheet-overlay .mmc-sheet-settings-column {
  display: grid;
  min-width: 0;
  gap: 10px;
  align-content: start;
}

.mmc-image-sheet-overlay .mmc-sheet-preview-rail > .mmc-sheet-render-preview { grid-column: auto; }

.mmc-image-sheet-overlay .mmc-sheet-preview-rail .mmc-sheet-render-media {
  height: clamp(160px,31dvh,390px);
}

.mmc-image-sheet-overlay .mmc-sheet-preview-rail .mmc-sheet-render-media img {
  width: 100%;
  height: 100%;
  min-height: 0;
  max-height: 100%;
  object-fit: contain;
}

.mmc-image-sheet-overlay .mmc-sheet-preview-rail .mmc-sheet-settings-preview .mmc-sheet-visual {
  max-width: min(450px,49dvh);
}

.mmc-image-sheet-overlay .mmc-sheet-settings-card {
  min-width: 0;
  border: 1px solid var(--sheet-line);
  border-radius: 12px;
  padding: 10px;
  background: var(--sheet-section);
}

.mmc-image-sheet-overlay .mmc-sheet-settings-card h3 {
  margin: 0 0 7px;
  font-size: 1.07em;
}

.mmc-image-sheet-overlay .mmc-sheet-context-fields {
  display: grid;
  grid-template-columns: minmax(0,1fr);
  gap: 7px;
}

.mmc-image-sheet-overlay .mmc-sheet-fields > .mmc-sheet-context-fields > .wide { grid-column: auto; }

.mmc-image-sheet-overlay .mmc-sheet-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 7px;
}

.mmc-image-sheet-overlay .mmc-sheet-preview-head h3 { margin: 0; }

.mmc-image-sheet-overlay .mmc-sheet-preview-aspect {
  padding: 2px 7px;
  border: 1px solid var(--sheet-line);
  border-radius: 999px;
  color: var(--sheet-muted);
  font-size: .83em;
  font-variant-numeric: tabular-nums;
}

.mmc-image-sheet-overlay .mmc-sheet-fields {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 7px;
  align-items: start;
}

.mmc-image-sheet-overlay .mmc-sheet-field {
  min-width: 0;
  display: grid;
  gap: 4px;
  color: var(--sheet-muted);
  font-size: .9em;
}

.mmc-image-sheet-overlay .mmc-sheet-fields .wide,.mmc-image-sheet-overlay .mmc-sheet-plan {
  grid-column: 1/-1;
}

.mmc-image-sheet-overlay :is(input:not([type=checkbox]):not([type=file]),select,textarea) {
  width: 100%;
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
  background: var(--sheet-bg);
  color: var(--sheet-text);
  border: 1px solid var(--sheet-line);
  border-radius: 8px;
  padding: 5px 7px;
  font: inherit;
}

.mmc-image-sheet-overlay textarea {
  resize: vertical;
  min-height: 42px;
}

.mmc-image-sheet-overlay .mmc-sheet-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: .9em;
  line-height: 1.35;
}

.mmc-image-sheet-overlay input[type=checkbox] {
  accent-color: var(--sheet-accent);
}

.mmc-image-sheet-overlay .mmc-sheet-results-head > :is(.mmc-sheet-list-back,button) { justify-self: start; }
.mmc-image-sheet-overlay .mmc-sheet-result-detail .mmc-sheet-image-card.wide img {
  height: auto; max-height: max(140px,calc(100dvh - 236px)); object-fit: contain;
}

.mmc-image-sheet-overlay .mmc-sheet-results,.mmc-image-sheet-overlay .mmc-sheet-results-head {
  display: grid;
  gap: 12px;
}

.mmc-image-sheet-overlay .mmc-sheet-results-head {
  grid-template-columns: minmax(0,1fr) auto;
  align-items: center;
}

.mmc-image-sheet-overlay .mmc-sheet-runs {
  display: grid;
  grid-template-columns: repeat(auto-fill,minmax(min(100%,156px),1fr));
  align-content: start;
  gap: 7px;
  padding: 3px;
}
.mmc-image-sheet-overlay .mmc-sheet-runs.mmc-sheet-library-pages { display:flex; flex-direction:column; }
.mmc-image-sheet-overlay .mmc-sheet-runs-page { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,156px),1fr)); gap:7px; }
.mmc-image-sheet-overlay .mmc-sheet-page-sentinel { height:1px; pointer-events:none; }
.mmc-image-sheet-overlay :is(.mmc-sheet-runs,.mmc-sheet-runs-status):empty { display: none; }
.mmc-image-sheet-overlay .mmc-sheet-run-card {
  display: grid;
  align-content: start;
  min-width: 0;
  gap: 5px;
  padding: 6px;
  border: 1px solid var(--sheet-line);
  border-radius: 8px;
  background: var(--sheet-section);
  color: var(--sheet-text);
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.mmc-image-sheet-overlay .mmc-sheet-run-card:is(:hover,:focus-visible,[aria-pressed=true]) {
  border-color: var(--sheet-accent);
}
.mmc-image-sheet-overlay .mmc-sheet-run-card img {
  display: block;
  width: 100%;
  height: min(92px,22dvh);
  object-fit: contain;
  background: var(--sheet-bg);
  border-radius: 4px;
}
.mmc-image-sheet-overlay .mmc-sheet-run-filename { overflow-wrap: anywhere; }
.mmc-image-sheet-overlay .mmc-sheet-run-time {
  color: var(--sheet-muted);
  font-size: .78em;
}
.mmc-image-sheet-overlay .mmc-sheet-run-item { position: relative; min-width: 0; }
.mmc-image-sheet-overlay .mmc-sheet-run-item .mmc-sheet-run-card { width: 100%; height: 100%; }
.mmc-image-sheet-overlay .mmc-sheet-run-delete {
  position: absolute;
  inset: 9px 9px auto auto;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--sheet-line);
  border-radius: 50%;
  background: var(--sheet-bg);
  color: var(--sheet-text);
  cursor: pointer;
}
.mmc-image-sheet-overlay .mmc-sheet-run-delete:is(:hover,:focus-visible) { border-color: var(--sheet-accent); }
.mmc-image-sheet-overlay .mmc-sheet-run-delete.armed { color: #ff9b93; border-color: currentColor; background: #471d1d; }
.mmc-image-sheet-overlay .mmc-sheet-queue-count { white-space: nowrap; color: var(--sheet-accent); }

.mmc-image-sheet-overlay .mmc-sheet-gallery {
  display: grid;
  grid-template-columns: repeat(4,minmax(0,1fr));
  gap: 9px;
}

.mmc-image-sheet-overlay .mmc-sheet-image-card {
  min-width: 0;
  display: grid;
  align-content: start;
  overflow: hidden;
  border-radius: 10px;
  border: 1px solid var(--sheet-line);
  background: var(--sheet-section);
}

.mmc-image-sheet-overlay .mmc-sheet-image-card.wide {
  grid-column: 1/-1;
}

.mmc-image-sheet-overlay .mmc-sheet-image-card img {
  width: 100%;
  max-height: 420px;
  object-fit: contain;
  background: var(--sheet-bg);
  display: block;
}

.mmc-image-sheet-overlay .mmc-sheet-image-card.individual img {
  aspect-ratio: 4/5;
  max-height: 320px;
}

.mmc-image-sheet-overlay .mmc-sheet-result-meta {
  padding: 8px 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.mmc-sheet-result-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 12px;
  color: var(--mmc-dim,#aaa);
  font-size: calc(11px * var(--mmc-type,1));
  font-variant-numeric: tabular-nums;
}

.mmc-reference-preview-large .mmc-sheet-result-stats {
  flex: none;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--mmc-surface);
}

.mmc-image-sheet-overlay :is(.mmc-sheet-image-card,.mmc-sheet-change-preview,.mmc-sheet-expression-photo) .mmc-reference-preview-target {
  cursor: zoom-in;
  outline-offset: -3px;
}

.mmc-image-sheet-overlay .mmc-sheet-small {
  display: grid;
  gap: 12px;
  width: min(420px,calc(100vw - 32px));
  padding: 16px;
}

.mmc-image-sheet-overlay .mmc-sheet-small .mmc-sheet-buttons {
  justify-content: flex-end;
}

.mmc-image-sheet-overlay:is(.mmc-sheet-choice-overlay,:has(.mmc-sheet-prompt-menu),:has(.mmc-sheet-photo-menu)) {
  align-items: safe center;
  overflow: auto;
  overscroll-behavior: contain;
}

.mmc-image-sheet-overlay .mmc-sheet-choice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 7px;
  min-width: 0;
  width: 100%;
  min-height: 29px;
  padding: 4px 7px;
  border: 1px solid var(--sheet-line);
  border-radius: 7px;
  background: var(--sheet-bg);
  color: var(--sheet-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.mmc-image-sheet-overlay .mmc-sheet-choice > span {
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}

.mmc-image-sheet-overlay .mmc-sheet-choice > svg { flex: none; color: var(--sheet-muted); }
.mmc-image-sheet-overlay .mmc-sheet-choice:has(.mmc-sheet-choice-metric) { flex-wrap:wrap; }
.mmc-image-sheet-overlay .mmc-sheet-choice-metric { color:var(--sheet-muted); font-size:.88em; }
.mmc-image-sheet-overlay .mmc-sheet-choice:disabled { opacity: .5; cursor: default; }
.mmc-image-sheet-overlay :is(.mmc-sheet-choice,.mmc-sheet-choice-option,.mmc-sheet-photo-thumb):focus-visible {
  outline: 2px solid var(--sheet-accent);
  outline-offset: 2px;
}

.mmc-image-sheet-overlay :is(.mmc-sheet-choice-dialog,.mmc-sheet-photo-menu,.mmc-sheet-prompt-menu) {
  width: min(596px,100%);
  display: grid;
  align-self: safe center;
  gap: 9px;
  padding: 12px;
}

.mmc-image-sheet-overlay :is(.mmc-sheet-choice-head,.mmc-sheet-photo-menu-head) {
  display: flex;
  gap: 8px;
  justify-content: space-between;
  align-items: center;
}

.mmc-image-sheet-overlay :is(.mmc-sheet-choice-head,.mmc-sheet-photo-menu-head) .mmc-close {
  flex: none;
  width: 28px;
  height: 28px;
  font-size: 1em;
  line-height: 1;
}

.mmc-image-sheet-overlay .mmc-sheet-choice-grid {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 7px;
}

.mmc-image-sheet-overlay :is(.mmc-sheet-choice-dialog,.mmc-sheet-photo-menu).is-scrollable {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 24px);
}
.mmc-image-sheet-overlay :is(.mmc-sheet-choice-dialog,.mmc-sheet-photo-menu).is-scrollable > header { flex: none; }
.mmc-image-sheet-overlay .mmc-sheet-choice-dialog.is-scrollable > :is(.mmc-sheet-note,input) { flex: none; }
.mmc-image-sheet-overlay :is(.mmc-sheet-choice-dialog,.mmc-sheet-photo-menu).is-scrollable > :is(.mmc-sheet-choice-grid,.mmc-sheet-photo-library) {
  min-height: 0;
  align-content: start;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-width: thin;
  padding: 4px;
}

.mmc-image-sheet-overlay .mmc-sheet-choice-option {
  display: grid;
  align-content: start;
  justify-content: stretch;
  gap: 4px;
  min-width: 0;
  padding: 7px;
  border: 1px solid var(--sheet-line);
  border-radius: 9px;
  background: var(--sheet-section);
  color: var(--sheet-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.mmc-image-sheet-overlay :is(.mmc-sheet-choice-option,.mmc-sheet-photo-thumb)[aria-pressed=true],
.mmc-image-sheet-overlay :is(.mmc-sheet-choice,.mmc-sheet-choice-option,.mmc-sheet-photo-thumb):hover:not(:disabled) {
  border-color: color-mix(in srgb,var(--sheet-accent) 60%,var(--sheet-line));
  background-color: color-mix(in srgb,var(--sheet-accent) 10%,var(--sheet-section));
}

.mmc-image-sheet-overlay .mmc-sheet-choice-option:disabled { opacity: .5; cursor: default; }
.mmc-image-sheet-overlay .mmc-sheet-choice-option-name { font-weight: 650; overflow-wrap: anywhere; }
.mmc-image-sheet-overlay .mmc-sheet-choice-option-detail { font-size: .88em; color: var(--sheet-muted); overflow-wrap: anywhere; }
.mmc-image-sheet-overlay .mmc-sheet-choice-option.text-only { padding: 8px 9px; }

.mmc-image-sheet-overlay :is(.mmc-sheet-choice-pager,.mmc-sheet-photo-page) {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  color: var(--sheet-muted);
}

.mmc-image-sheet-overlay .mmc-sheet-choice-pager:empty { display: none; }

.mmc-image-sheet-overlay .mmc-sheet-visual {
  display: grid;
  align-content: center;
  min-width: 0;
  min-height: 40px;
  box-sizing: border-box;
  padding: 5px;
  overflow: hidden;
  border: 1px solid var(--sheet-line);
  border-radius: 7px;
  background: color-mix(in srgb,var(--sheet-bg) 70%,var(--sheet-section));
  color: color-mix(in srgb,var(--sheet-accent) 74%,var(--sheet-text));
}

.mmc-image-sheet-overlay .mmc-sheet-visual-views {
  display: grid;
  grid-template-columns: repeat(var(--sheet-columns,4),minmax(0,1fr));
  gap: 4px;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-view {
  display: grid;
  grid-template-rows: 31px minmax(1.2em,auto);
  justify-items: center;
  align-items: center;
  min-width: 0;
  padding: 2px;
  background: color-mix(in srgb,var(--sheet-muted) 7%,var(--sheet-bg));
  border: 1px solid color-mix(in srgb,var(--sheet-muted) 19%,var(--sheet-bg));
  border-radius: 4px;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-view small {
  min-width: 0;
  max-width: 100%;
  color: var(--sheet-muted);
  font-size: .72em;
  line-height: 1.2;
  text-align: center;
  overflow-wrap: anywhere;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-label-compact { display: none; }

.mmc-image-sheet-overlay .mmc-sheet-single-portrait {
  display: grid;
  width: min(100%,45px);
  justify-self: center;
}
.mmc-image-sheet-overlay .mmc-sheet-settings-preview .mmc-sheet-single-portrait { width: min(100%,120px); }
.mmc-image-sheet-overlay .mmc-sheet-single-portrait .mmc-sheet-visual-view { grid-template-rows: minmax(0,1fr) auto; }
.mmc-image-sheet-overlay .mmc-sheet-single-portrait .mmc-sheet-figure { width: 100%; height: 100%; justify-content: center; }
.mmc-image-sheet-overlay .mmc-sheet-single-portrait .mmc-sheet-figure-head { width: 82%; height: 90%; }
.mmc-image-sheet-overlay .mmc-sheet-single-portrait .mmc-sheet-figure-body { display: none; }

.mmc-image-sheet-overlay .mmc-sheet-figure {
  --figure-ink: color-mix(in srgb,var(--sheet-accent) 66%,var(--sheet-text));
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  width: 19px;
  height: 30px;
  color: var(--figure-ink);
}

.mmc-image-sheet-overlay .mmc-sheet-figure-head {
  position: relative;
  display: block;
  width: 8px;
  height: 9px;
  flex: none;
  border-radius: 46% 46% 42% 42%;
  background: radial-gradient(circle at 32% 52%,var(--sheet-bg) 9%,transparent 12%),
    radial-gradient(circle at 68% 52%,var(--sheet-bg) 9%,transparent 12%),currentColor;
}

.mmc-image-sheet-overlay .mmc-sheet-figure-body {
  display: block;
  width: 16px;
  height: 20px;
  flex: none;
  background: currentColor;
  clip-path: polygon(31% 0,69% 0,84% 17%,100% 58%,83% 64%,72% 41%,77% 100%,58% 100%,50% 71%,42% 100%,23% 100%,28% 41%,17% 64%,0 58%,16% 17%);
}

.mmc-image-sheet-overlay .mmc-sheet-figure:is(.quarter-left,.profile-left) .mmc-sheet-figure-head::after,
.mmc-image-sheet-overlay .mmc-sheet-figure:is(.quarter-right,.profile-right) .mmc-sheet-figure-head::after {
  position: absolute;
  content: "";
  width: 3px;
  height: 4px;
  top: 39%;
  background: currentColor;
}

.mmc-image-sheet-overlay .mmc-sheet-figure:is(.quarter-left,.profile-left) .mmc-sheet-figure-head::after {
  left: -2px;
  clip-path: polygon(80% 0,100% 100%,0 64%);
}

.mmc-image-sheet-overlay .mmc-sheet-figure:is(.quarter-right,.profile-right) .mmc-sheet-figure-head::after {
  right: -2px;
  clip-path: polygon(20% 0,100% 64%,0 100%);
}

.mmc-image-sheet-overlay .mmc-sheet-figure:is(.quarter-left,.quarter-right) .mmc-sheet-figure-body { transform: scaleX(.8) skewX(7deg); }
.mmc-image-sheet-overlay .mmc-sheet-figure.quarter-right .mmc-sheet-figure-body { transform: scaleX(.8) skewX(-7deg); }
.mmc-image-sheet-overlay .mmc-sheet-figure:is(.profile-left,.profile-right) .mmc-sheet-figure-body { transform: scaleX(.55); }
.mmc-image-sheet-overlay .mmc-sheet-figure.profile-left .mmc-sheet-figure-head {
  background: radial-gradient(circle at 27% 47%,var(--sheet-bg) 10%,transparent 13%),currentColor;
}
.mmc-image-sheet-overlay .mmc-sheet-figure.profile-right .mmc-sheet-figure-head {
  background: radial-gradient(circle at 73% 47%,var(--sheet-bg) 10%,transparent 13%),currentColor;
}
.mmc-image-sheet-overlay .mmc-sheet-figure.back .mmc-sheet-figure-head {
  background: color-mix(in srgb,currentColor 63%,var(--sheet-bg));
}

.mmc-image-sheet-overlay .mmc-sheet-visual-views.closeups .mmc-sheet-figure-head { width: 15px; height: 17px; }
.mmc-image-sheet-overlay .mmc-sheet-visual-views.closeups .mmc-sheet-figure-body {
  width: 18px;
  height: 7px;
  clip-path: polygon(20% 0,80% 0,100% 100%,0 100%);
}

.mmc-image-sheet-overlay .mmc-sheet-settings-preview .mmc-sheet-closeup-turnaround .mmc-sheet-visual-view {
  aspect-ratio: 2 / 3;
  grid-template-rows: minmax(0,1fr) auto;
}

.mmc-image-sheet-overlay .mmc-sheet-settings-preview .mmc-sheet-closeup-turnaround .mmc-sheet-figure {
  width: min(82%,100px);
  height: 76%;
  max-height: 115px;
  justify-content: center;
  transform: none;
}

.mmc-image-sheet-overlay .mmc-sheet-settings-preview .mmc-sheet-closeup-turnaround .mmc-sheet-figure-head {
  width: 55%;
  height: 58%;
}

.mmc-image-sheet-overlay .mmc-sheet-settings-preview .mmc-sheet-closeup-turnaround .mmc-sheet-figure-body {
  width: 87%;
  height: 31%;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-views.closeups .mmc-sheet-figure:is(.smile,.surprise,.frown) .mmc-sheet-figure-head::after {
  position: absolute;
  content: "";
  width: 5px;
  height: 3px;
  bottom: 2px;
  left: calc(50% - 2.5px);
  border-bottom: 1px solid var(--sheet-bg);
  border-radius: 50%;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-views.closeups .mmc-sheet-figure.surprise .mmc-sheet-figure-head::after {
  width: 3px;
  height: 3px;
  left: calc(50% - 1.5px);
  background: var(--sheet-bg);
}

.mmc-image-sheet-overlay .mmc-sheet-visual-views.closeups .mmc-sheet-figure.frown .mmc-sheet-figure-head::after {
  border-bottom: 0;
  border-top: 1px solid var(--sheet-bg);
}

.mmc-image-sheet-overlay .mmc-sheet-visual-composite {
  display: flex;
  align-items: stretch;
  gap: 6px;
  width: 100%;
  max-width: calc(var(--sheet-composite-width,296px) + 95px);
  margin-inline: auto;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-composite-rows { min-width: 0; flex: 1; display: grid; gap: 5px; }
.mmc-image-sheet-overlay .mmc-sheet-visual-views.composed .mmc-sheet-visual-view { grid-template-rows: minmax(38px,auto) minmax(1.3em,auto); }
.mmc-image-sheet-overlay .mmc-sheet-visual-views.composed .mmc-sheet-figure { transform: scale(1.14); }
.mmc-image-sheet-overlay .mmc-sheet-settings-preview .mmc-sheet-visual-views.composed .mmc-sheet-visual-view {
  aspect-ratio: 1 / var(--sheet-body-ratio,2.2);
  min-height: 0;
}

.mmc-image-sheet-overlay .mmc-sheet-settings-preview .mmc-sheet-visual { max-width: 500px; margin-inline: auto; }
.mmc-image-sheet-overlay .mmc-sheet-settings-preview .mmc-sheet-visual-composite-rows {
  max-width: var(--sheet-composite-width,296px);
  margin-inline: auto;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-wide {
  grid-template-columns: var(--sheet-wide-columns);
  grid-template-rows: minmax(0,1fr);
  box-sizing: border-box;
  width: 100%;
  aspect-ratio: var(--sheet-wide-aspect,16 / 9);
}

.mmc-image-sheet-overlay .mmc-sheet-visual-wide .mmc-sheet-visual-view {
  grid-template-rows: minmax(0,1fr) auto;
  min-height: 0;
  align-items: center;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-wide .mmc-sheet-visual-portrait {
  background: color-mix(in srgb,var(--sheet-accent) 12%,var(--sheet-bg));
  border-color: color-mix(in srgb,var(--sheet-accent) 52%,var(--sheet-line));
}

.mmc-image-sheet-overlay .mmc-sheet-visual-wide .mmc-sheet-visual-view .mmc-sheet-figure {
  width: min(80%,58px);
  height: 92%;
  max-height: 106px;
  justify-content: center;
  transform: none;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-wide .mmc-sheet-figure-head {
  width: min(55%,22px);
  height: 26%;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-wide .mmc-sheet-figure-body {
  width: 90%;
  height: 70%;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-wide .mmc-sheet-visual-portrait .mmc-sheet-figure {
  width: min(88%,122px);
  max-height: 162px;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-portrait .mmc-sheet-figure-head {
  width: min(55%,67px);
  height: 66%;
  border-radius: 46% 44% 46% 44%;
  box-shadow: inset 0 3px color-mix(in srgb,currentColor 69%,var(--sheet-bg));
}

.mmc-image-sheet-overlay .mmc-sheet-visual-portrait .mmc-sheet-figure-head::after {
  position: absolute;
  content: "";
  left: 43%;
  bottom: 23%;
  width: 15%;
  height: 3%;
  border-radius: 50%;
  background: var(--sheet-bg);
}

.mmc-image-sheet-overlay .mmc-sheet-visual-portrait .mmc-sheet-figure-body {
  width: 86%;
  height: 30%;
  clip-path: polygon(35% 0,65% 0,70% 20%,88% 41%,100% 100%,0 100%,12% 41%,30% 20%);
}

.mmc-image-sheet-overlay .mmc-sheet-visual-reference {
  width: 21%;
  min-width: 38px;
  border-radius: 4px;
  display: grid;
  align-content: center;
  gap: 3px;
  background: var(--sheet-section);
  padding: 3px;
  color: var(--sheet-muted);
  font-size: .82em;
  text-align: center;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-reference img {
  width: 100%;
  min-height: 0;
  max-height: 110px;
  object-fit: contain;
  border-radius: 3px;
  display: block;
}

.mmc-image-sheet-overlay :is(.mmc-sheet-visual-framing,.mmc-sheet-visual-proportion) {
  position: relative;
  min-height: 48px;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-framing .crop {
  position: absolute;
  left: calc(50% - 16px);
  top: 5px;
  width: 30px;
  height: 19px;
  border: 1px dashed currentColor;
  border-radius: 4px;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-framing.full .crop { height: 37px; }
.mmc-image-sheet-overlay .mmc-sheet-visual-framing.source .mmc-sheet-figure { clip-path: inset(0 0 49%); }

.mmc-image-sheet-overlay .mmc-sheet-visual-proportion > i {
  width: calc(42px / var(--sheet-panel-ratio,2.2));
  height: 42px;
  border: 1px solid currentColor;
  background: color-mix(in srgb,currentColor 16%,var(--sheet-bg));
  border-radius: 4px;
}

.mmc-image-sheet-overlay :is(.mmc-sheet-visual-frames,.mmc-sheet-visual-speed,.mmc-sheet-visual-model,.mmc-sheet-visual-resolution) {
  min-height: 30px;
  display: flex;
  gap: 4px;
  justify-content: center;
  align-items: center;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-frames > i {
  width: min(22%,32px);
  height: 21px;
  border: 1px solid currentColor;
  border-radius: 3px;
  background: color-mix(in srgb,currentColor 12%,var(--sheet-bg));
}

.mmc-image-sheet-overlay .mmc-sheet-visual-frames > i:only-child { width: 70%; max-width: 120px; }
.mmc-image-sheet-overlay .mmc-sheet-visual-frames.with-source > i:first-child { width: 20%; background: color-mix(in srgb,currentColor 30%,var(--sheet-bg)); }
.mmc-image-sheet-overlay .mmc-sheet-visual-frames.with-source > i:last-child { width: 55%; }

.mmc-image-sheet-overlay .mmc-sheet-visual-speed > i {
  width: clamp(12px,15%,21px);
  height: 18px;
  display: grid;
  place-items: center;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-size: .72em;
  font-style: normal;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-resolution > b {
  width: calc(32px + var(--sheet-resolution,.25) * 58px);
  height: 23px;
  display: grid;
  place-items: center;
  white-space: nowrap;
  border: 1px solid currentColor;
  border-radius: 4px;
}

.mmc-image-sheet-overlay .mmc-sheet-visual-grain {
  display: block;
  height: 27px;
  margin: 1px 10%;
  border: 1px solid color-mix(in srgb,currentColor 38%,var(--sheet-bg));
  border-radius: 4px;
  background: radial-gradient(circle,var(--sheet-bg) 18%,transparent 25%) 0 0 / 5px 5px,
    linear-gradient(95deg,color-mix(in srgb,currentColor 22%,var(--sheet-bg)),color-mix(in srgb,currentColor 54%,var(--sheet-bg)));
  background-blend-mode: soft-light,normal;
  filter: blur(calc((1 - var(--sheet-grain,1)) * .62px));
}

.mmc-image-sheet-overlay .mmc-sheet-prompt-button { margin-inline-start: auto; }
.mmc-image-sheet-overlay .mmc-sheet-prompt-menu {
  width: min(1000px,100%);
  padding: clamp(12px,1.6vw,22px);
  gap: 12px;
}
.mmc-image-sheet-overlay .mmc-sheet-prompt-body { display: grid; min-width: 0; gap: 16px; }
.mmc-image-sheet-overlay .mmc-sheet-prompt-block { display: grid; min-width: 0; gap: 8px; }
.mmc-image-sheet-overlay .mmc-sheet-prompt-block + .mmc-sheet-prompt-block {
  padding-block-start: 12px;
  border-block-start: 1px solid var(--sheet-line);
}
.mmc-image-sheet-overlay .mmc-sheet-resolution-row {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  align-items: end;
  gap: 7px;
}

.mmc-image-sheet-overlay :is(.mmc-sheet-change-button,.mmc-sheet-expression-button) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 29px;
  gap: 6px;
  border-radius: 8px;
  color: var(--sheet-text);
  background: var(--sheet-section);
}

.mmc-image-sheet-overlay .mmc-sheet-expression-button.is-configured {
  color: var(--sheet-accent);
  border-color: color-mix(in srgb,var(--sheet-accent) 42%,var(--sheet-line));
}
.mmc-image-sheet-overlay .mmc-sheet-expression-button > svg { flex: none; }
.mmc-image-sheet-overlay .mmc-sheet-expression-button > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mmc-image-sheet-overlay .mmc-sheet-expression-menu { width: min(1320px,100%); }
.mmc-image-sheet-overlay .mmc-sheet-expression-menu:has(.mmc-sheet-expression-presets) {
  display: flex;
  flex-direction: column;
  max-height: max(376px,calc(100dvh - 24px));
}
.mmc-image-sheet-overlay .mmc-sheet-expression-menu:has(.mmc-sheet-expression-presets) > :not(.mmc-sheet-expression-controls),
.mmc-image-sheet-overlay .mmc-sheet-expression-controls:has(.mmc-sheet-expression-presets) > .mmc-sheet-field {
  flex: none;
}
.mmc-image-sheet-overlay .mmc-sheet-expression-menu > .mmc-sheet-note { margin: 0; }
.mmc-image-sheet-overlay :is(.mmc-sheet-expression-targets,.mmc-sheet-expression-slots,.mmc-sheet-expression-actions) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
.mmc-image-sheet-overlay .mmc-sheet-expression-menu [hidden] { display: none; }
.mmc-image-sheet-overlay :is(.mmc-sheet-expression-targets,.mmc-sheet-expression-slots) .mmc-sheet-button[aria-pressed=true] {
  color: var(--sheet-accent);
  border-color: color-mix(in srgb,var(--sheet-accent) 52%,var(--sheet-line));
  background: color-mix(in srgb,var(--sheet-accent) 12%,var(--sheet-section));
}
.mmc-image-sheet-overlay .mmc-sheet-expression-slots .mmc-sheet-button { flex: 1 1 auto; }
.mmc-image-sheet-overlay .mmc-sheet-expression-controls { display: grid; min-width: 0; gap: 7px; }
.mmc-image-sheet-overlay .mmc-sheet-expression-controls:has(.mmc-sheet-expression-presets) {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.mmc-image-sheet-overlay .mmc-sheet-expression-actions { justify-content: flex-end; }

.mmc-image-sheet-overlay :is(.mmc-sheet-expression-modes,.mmc-sheet-expression-presets) {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 5px;
}
.mmc-image-sheet-overlay .mmc-sheet-expression-presets {
  grid-template-columns: repeat(3,minmax(0,1fr));
  align-content: start;
  min-height: 0;
  max-height: min(42dvh,356px);
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-width: thin;
  padding: 2px;
}
.mmc-image-sheet-overlay :is(.mmc-sheet-expression-modes,.mmc-sheet-expression-presets) .mmc-sheet-button {
  min-width: 0;
  min-height: 29px;
  padding: 4px 6px;
  border-radius: 8px;
  background: var(--sheet-section);
}
.mmc-image-sheet-overlay :is(.mmc-sheet-expression-modes,.mmc-sheet-expression-presets) .mmc-sheet-button[aria-pressed=true] {
  color: var(--sheet-accent);
  border-color: color-mix(in srgb,var(--sheet-accent) 52%,var(--sheet-line));
  background: color-mix(in srgb,var(--sheet-accent) 12%,var(--sheet-section));
}
.mmc-image-sheet-overlay .mmc-sheet-expression-photo-row {
  display: grid;
  grid-template-columns: minmax(104px, .6fr) minmax(0,1fr);
  gap: 8px;
  align-items: start;
}
.mmc-image-sheet-overlay .mmc-sheet-expression-photo {
  min-height: 90px;
  padding: 5px;
  display: grid;
  place-items: center;
  align-content: center;
  text-align: center;
  gap: 4px;
  color: var(--sheet-muted);
  border: 1px dashed var(--sheet-line);
  border-radius: 8px;
  background: var(--sheet-section);
}
.mmc-image-sheet-overlay .mmc-sheet-expression-photo.dragging { color: var(--sheet-accent); border-color: var(--sheet-accent); }
.mmc-image-sheet-overlay .mmc-sheet-expression-photo img { width: 100%; height: clamp(74px,23dvh,146px); object-fit: contain; }
.mmc-image-sheet-overlay .mmc-sheet-expression-photo-tools { display: grid; align-content: start; gap: 6px; }
.mmc-image-sheet-overlay .mmc-sheet-expression-photo-tools p,.mmc-image-sheet-overlay .mmc-sheet-expression-status { margin: 0; }
.mmc-image-sheet-overlay .mmc-sheet-expression-status:empty { display: none; }

.mmc-image-sheet-overlay .mmc-sheet-render-preview { display: grid; min-width: 0; gap: 7px; }
.mmc-image-sheet-overlay .mmc-sheet-render-preview [hidden] { display: none; }
.mmc-image-sheet-overlay :is(.mmc-sheet-render-head,.mmc-sheet-render-readout) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 10px;
}
.mmc-image-sheet-overlay .mmc-sheet-render-head { justify-content: space-between; }
.mmc-image-sheet-overlay .mmc-sheet-render-head h3 { margin: 0; }
.mmc-image-sheet-overlay :is(.mmc-sheet-render-state,.mmc-sheet-render-clock,.mmc-sheet-render-steps,.mmc-sheet-render-resolution) {
  color: var(--sheet-muted);
  font-size: .89em;
  font-variant-numeric: tabular-nums;
}
.mmc-image-sheet-overlay .mmc-sheet-render-preview[data-phase=running] .mmc-sheet-render-state { color: var(--sheet-accent); }
.mmc-image-sheet-overlay .mmc-sheet-render-preview[data-phase=failed] .mmc-sheet-render-state { color: var(--mmc-error,#f69089); }
.mmc-image-sheet-overlay .mmc-sheet-render-media {
  display: grid;
  place-items: center;
  min-width: 0;
  min-height: 112px;
  overflow: hidden;
  border: 1px solid var(--sheet-line);
  border-radius: 8px;
  background: var(--sheet-bg);
}
.mmc-image-sheet-overlay .mmc-sheet-render-media img { display: block; max-width: 100%; max-height: min(380px,48vh); object-fit: contain; }
.mmc-image-sheet-overlay .mmc-sheet-render-placeholder {
  display: grid;
  justify-items: center;
  gap: 5px;
  padding: 8px;
  color: var(--sheet-muted);
  text-align: center;
}
.mmc-image-sheet-overlay .mmc-sheet-render-readout:not(:has(:not([hidden]))) { display: none; }
.mmc-image-sheet-overlay .mmc-sheet-render-results { margin-inline-start: auto; }
.mmc-image-sheet-overlay .mmc-sheet-render-progress { width: 100%; height: 7px; accent-color: var(--sheet-accent); }

.mmc-image-sheet-overlay .mmc-sheet-change-menu {
  width: min(640px,100%);
  gap: 12px;
  padding: 14px;
}

.mmc-image-sheet-overlay .mmc-sheet-change-tabs {
  display: grid;
  grid-template-columns: repeat(auto-fit,minmax(min(102px,100%),1fr));
  gap: 5px;
}


.mmc-reference-paint-overlay.mmc-overlay { padding: clamp(7px,1.5vw,24px); }
.mmc-reference-paint.mmc-crop {
  box-sizing: border-box;
  width: min(1800px,100%);
  height: min(1100px,100%);
  max-height: 100%;
  min-width: 0;
  min-height: 0;
  color: var(--mmc-text);
}
.mmc-reference-paint > :not(.mmc-crop-frame) { flex: 0 0 auto; }
.mmc-reference-paint .mmc-trim-head-row { min-width: 0; }
.mmc-reference-paint .mmc-trim-head-row strong { flex-shrink: 0; }
.mmc-reference-paint .mmc-trim-head-row .mmc-close { margin-inline-start: auto; flex-shrink: 0; }
.mmc-reference-paint .mmc-trim-head-row strong { color: var(--mmc-text); font-size: calc(14px * var(--mmc-type)); }
.mmc-reference-paint .mmc-crop-tool { width: 31px; height: 31px; padding: 0; justify-content: center; }
.mmc-reference-paint .mmc-crop-stage { border-radius: 4px; }
.mmc-reference-paint .mmc-crop-window { outline-offset: -1px; }
.mmc-reference-paint :is(.mmc-crop-nw,.mmc-crop-ne) { top: 0; }
.mmc-reference-paint :is(.mmc-crop-sw,.mmc-crop-se) { bottom: 0; }
.mmc-reference-paint :is(.mmc-crop-nw,.mmc-crop-sw) { left: 0; }
.mmc-reference-paint :is(.mmc-crop-ne,.mmc-crop-se) { right: 0; }
.mmc-reference-paint .mmc-crop-n { top: 0; }
.mmc-reference-paint .mmc-crop-s { bottom: 0; }
.mmc-reference-paint .mmc-crop-w { left: 0; }
.mmc-reference-paint .mmc-crop-e { right: 0; }
.mmc-reference-paint :is(.mmc-crop-n,.mmc-crop-s,.mmc-crop-w,.mmc-crop-e)::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  translate: -50% -50%;
  border-radius: 4px;
  background: #f7dcae;
  box-shadow: 0 0 0 1px #442d15;
  pointer-events: none;
}
.mmc-reference-paint :is(.mmc-crop-n,.mmc-crop-s)::after { width: 16px; height: 3px; }
.mmc-reference-paint :is(.mmc-crop-w,.mmc-crop-e)::after { width: 3px; height: 16px; }
.mmc-reference-paint .mmc-crop-frame {
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
  border-radius: 8px;
  background: var(--mmc-media-bg);
}
.mmc-reference-paint .mmc-crop-canvas { max-width: none; max-height: none; }
.mmc-reference-paint .mmc-crop-frame.is-zoomed { display: block; overflow: auto; }
.mmc-reference-paint .is-zoomed .mmc-crop-stage { max-width: none; }
.mmc-reference-paint .sampling-color { cursor: crosshair; }
.mmc-reference-paint .painting .mmc-crop-window { visibility: hidden; pointer-events: none; }
.mmc-reference-paint-tools, .mmc-reference-paint-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 8px;
}
.mmc-reference-paint-tools > label {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--mmc-dim);
  font-size: calc(12px * var(--mmc-type));
}
.mmc-reference-paint-tools input[type=range] { width: min(96px,23vw); accent-color: var(--mmc-strong); }
.mmc-reference-paint-tools { position: relative; }
.mmc-reference-color-tools { gap: 4px; }
.mmc-picture-color-toggle .mmc-picture-color-preview {
  width: 17px;
  height: 17px;
  border: 1px solid var(--mmc-dim);
  border-radius: 4px;
}
.mmc-picture-color-panel {
  position: absolute;
  z-index: 2;
  inset: calc(100% + 5px) 0 auto;
  margin-inline: auto;
  width: min(265px,100%);
  box-sizing: border-box;
  padding: 10px;
  border: 1px solid var(--mmc-line);
  border-radius: 10px;
  background: var(--mmc-float);
  box-shadow: 0 10px 28px var(--mmc-shadow);
  display: grid;
  gap: 7px;
}
.mmc-picture-color-panel[hidden] { display: none; }
.mmc-picture-color-panel canvas { width: 100%; height: 88px; touch-action: none; cursor: crosshair; border-radius: 4px; }
.mmc-reference-paint-tools .mmc-picture-color-panel input[type=range] { width: 100%; margin: 0; }
.mmc-picture-color-panel label { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.mmc-picture-color-panel input[type=text] {
  width: 8ch;
  color: var(--mmc-text);
  background: var(--mmc-media-bg);
  border: 1px solid var(--mmc-line);
  border-radius: 4px;
  padding: 4px 6px;
}
.mmc-picture-sample-hint { flex: 1 0 100%; color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); }
@media (max-width: 560px), (max-height: 500px) {
  .mmc-reference-paint.mmc-crop { padding: 8px; gap: 6px; }
  .mmc-reference-paint-tools, .mmc-reference-paint .mmc-trim-foot { gap: 4px; }
  .mmc-reference-paint-tools .mmc-ghost { font-size: 12px; padding: 3px 5px; min-height: 26px; }
  .mmc-picture-color-panel canvas { height: 50px; }
}
@media (max-width: 480px) {
  .mmc-reference-paint .mmc-trim-head-row {
    display: grid;
    grid-template-columns: minmax(0,1fr) auto;
    gap: 0 6px;
  }
  .mmc-reference-paint .mmc-trim-head-row strong { grid-area: 1 / 1; white-space: nowrap; }
  .mmc-reference-paint .mmc-trim-head-row .mmc-trim-name { grid-area: 2 / 1; }
  .mmc-reference-paint .mmc-trim-head-row .mmc-close { grid-area: 1 / 2 / 3 / 3; }
  .mmc-reference-paint .mmc-trim-foot { column-gap: 4px; row-gap: 3px; }
  .mmc-reference-paint-tools :is([data-reference-tool],.mmc-picture-color-toggle,.mmc-reference-paint-reset) > span:not(.mmc-picture-color-preview) { display: none; }
  .mmc-reference-paint-tools > label > span { display: none; }
  .mmc-reference-paint-tools .mmc-ghost { justify-content: center; min-width: 26px; }
  .mmc-reference-paint .mmc-crop-tool { width: 25px; height: 25px; }
  .mmc-reference-paint .mmc-trim-foot :is(.mmc-add,.mmc-ghost,.mmc-plate-tool,.mmc-seg-opt) {
    font-size: 12px;
    min-height: 24px;
    padding: 3px 5px;
  }
}
.mmc-reference-paint-tools output { color: var(--mmc-dim); min-width: 3.4em; text-align: center; font-variant-numeric: tabular-nums; }
.mmc-reference-paint-tools .mmc-ghost { display: inline-flex; gap: 5px; align-items: center; }
.mmc-reference-paint-tools .mmc-ghost[aria-pressed=true] { color: var(--mmc-strong); border-color: currentColor; }

.mmc-image-sheet-overlay .mmc-sheet-change-tabs .mmc-sheet-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 29px;
  padding-inline: 5px;
  border-radius: 8px;
  color: var(--sheet-muted);
}

.mmc-image-sheet-overlay .mmc-sheet-change-tabs .mmc-sheet-button[aria-pressed=true] {
  color: var(--sheet-accent);
  border-color: color-mix(in srgb,var(--sheet-accent) 55%,var(--sheet-line));
  background: color-mix(in srgb,var(--sheet-accent) 12%,var(--sheet-section));
}

.mmc-image-sheet-overlay .mmc-sheet-change-tabs .has-change::after {
  content: "";
  width: 5px;
  height: 5px;
  flex: 0 0 5px;
  border-radius: 50%;
  background: var(--sheet-accent);
}

.mmc-image-sheet-overlay .mmc-sheet-change-content {
  display: grid;
  grid-template-columns: minmax(124px, .56fr) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  min-width: 0;
}

.mmc-image-sheet-overlay .mmc-sheet-change-media {
  display: grid;
  min-width: 0;
  gap: 5px;
}

.mmc-image-sheet-overlay .mmc-sheet-change-preview {
  display: grid;
  place-items: center;
  align-content: center;
  min-width: 0;
  min-height: 104px;
  padding: 5px;
  overflow-wrap: anywhere;
  text-align: center;
  color: var(--sheet-muted);
  border: 1px dashed var(--sheet-line);
  border-radius: 9px;
  background: var(--sheet-section);
}

.mmc-image-sheet-overlay .mmc-sheet-change-preview:not(.has-photo) { gap: 6px; }
.mmc-image-sheet-overlay .mmc-sheet-change-preview strong { padding: 0 5px; font-weight: 500; }
.mmc-image-sheet-overlay .mmc-sheet-change-preview svg { color: var(--sheet-accent); }

.mmc-image-sheet-overlay .mmc-sheet-change-preview img {
  width: 100%;
  height: clamp(82px,23dvh,152px);
  min-width: 0;
  border-radius: 5px;
  object-fit: contain;
  display: block;
}

.mmc-image-sheet-overlay .mmc-sheet-change-menu.dragging .mmc-sheet-change-preview {
  color: var(--sheet-accent);
  border-color: var(--sheet-accent);
  background: color-mix(in srgb,var(--sheet-accent) 12%,var(--sheet-section));
}

.mmc-image-sheet-overlay .mmc-sheet-change-filename {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--sheet-muted);
}

.mmc-image-sheet-overlay .mmc-sheet-change-options {
  min-width: 0;
  display: grid;
  gap: 7px;
}

.mmc-image-sheet-overlay .mmc-sheet-change-options p { margin: 0; }
.mmc-image-sheet-overlay .mmc-sheet-change-options textarea { min-height: 54px; }

.mmc-image-sheet-overlay .mmc-sheet-change-status {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--mmc-error,#f69089);
}

.mmc-image-sheet-overlay .mmc-sheet-change-status:empty { display: none; }

.mmc-image-sheet-overlay .mmc-sheet-change-fragment {
  min-width: 0;
  justify-self: start;
}

.mmc-image-sheet-overlay .mmc-sheet-prompt-references {
  margin: 0;
  padding: 6px 9px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  color: var(--sheet-muted);
  border: 1px solid var(--sheet-line);
  border-radius: 8px;
  overflow-wrap: anywhere;
  list-style: none;
}

.mmc-image-sheet-overlay .mmc-sheet-prompt-references li { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.mmc-image-sheet-overlay .mmc-sheet-prompt-references code { color: var(--sheet-accent); white-space: nowrap; }

.mmc-image-sheet-overlay :is(.mmc-sheet-prompt-head,.mmc-sheet-prompt-actions) {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.mmc-image-sheet-overlay .mmc-sheet-prompt-head h4 { margin: 0; font-size: 1em; }
.mmc-image-sheet-overlay .mmc-sheet-prompt-actions { margin-inline-start: auto; justify-content: flex-end; }
.mmc-image-sheet-overlay .mmc-sheet-prompt-actions > .mmc-sheet-note:empty { display: none; }
.mmc-image-sheet-overlay .mmc-sheet-prompt-meta {
  color: var(--sheet-muted);
  font-size: .9em;
  font-variant-numeric: tabular-nums;
}
.mmc-image-sheet-overlay .mmc-sheet-prompt-body pre {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--sheet-line);
  border-radius: 8px;
  background: var(--sheet-section);
  font: inherit;
  font-size: 1.08em;
  line-height: 1.53;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.mmc-image-sheet-overlay .mmc-sheet-photo-library {
  display: grid;
  grid-template-columns: repeat(3,minmax(0,1fr));
  gap: 6px;
}

.mmc-image-sheet-overlay .mmc-sheet-photo-thumb {
  min-width: 0;
  display: grid;
  align-content: start;
  gap: 4px;
  text-align: left;
  padding: 5px;
  font: inherit;
  color: var(--sheet-text);
  background: var(--sheet-section);
  border: 1px solid var(--sheet-line);
  border-radius: 7px;
  cursor: pointer;
}

.mmc-image-sheet-overlay .mmc-sheet-photo-thumb img {
  display: block;
  width: 100%;
  height: min(100px,20dvh);
  object-fit: contain;
  background: var(--sheet-bg);
  border-radius: 4px;
}

.mmc-image-sheet-overlay .mmc-sheet-photo-thumb :is(span,strong,small) { min-width: 0; overflow-wrap: anywhere; }
.mmc-image-sheet-overlay .mmc-sheet-seed {
  grid-template-columns: max-content minmax(0,1fr);
  align-items: center;
  gap: 7px;
}

.mmc-image-sheet-overlay .mmc-sheet-seed-pill {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  border: 1px solid var(--sheet-line);
  border-radius: 999px;
  background: var(--sheet-bg);
  overflow: hidden;
}

.mmc-image-sheet-overlay .mmc-sheet-seed-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: max(26px,1.95em);
  box-sizing: border-box;
  flex: none;
  padding: 0 .62em;
  border: 0;
  background: transparent;
  color: var(--sheet-muted);
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
}

.mmc-image-sheet-overlay .mmc-sheet-seed-action[aria-pressed=true] {
  background: color-mix(in srgb,var(--sheet-accent) 18%,transparent);
  color: var(--sheet-accent);
}

.mmc-image-sheet-overlay .mmc-sheet-seed-action:hover:not(:disabled) {
  background: color-mix(in srgb,var(--sheet-accent) 24%,transparent);
  color: var(--sheet-text);
}

.mmc-image-sheet-overlay .mmc-sheet-seed-action:disabled { opacity: .58; cursor: default; }
.mmc-image-sheet-overlay .mmc-sheet-seed-dice svg { flex: none; }
.mmc-image-sheet-overlay .mmc-sheet-seed-mark { display: flex; flex: 0 0 12px; color: var(--sheet-muted); }
.mmc-image-sheet-overlay .mmc-sheet-seed-mark svg { flex: none; }
.mmc-image-sheet-overlay .mmc-sheet-seed-modes { display: flex; flex: none; border-inline-start: 1px solid var(--sheet-line); }

.mmc-image-sheet-overlay .mmc-sheet-seed-pill .mmc-sheet-seed-input {
  flex: 0 1 auto;
  width: 17ch;
  min-width: 3ch;
  border: 0;
  border-radius: 0;
  padding: .2em .55em;
  background: transparent;
  color: var(--sheet-text);
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
}

.mmc-image-sheet-overlay .mmc-sheet-seed-pill :is(.mmc-sheet-seed-action,.mmc-sheet-seed-input):focus-visible {
  outline: 2px solid var(--sheet-accent);
  outline-offset: -2px;
}

@media(max-width:460px) {
  .mmc-image-sheet-overlay .mmc-sheet-seed { grid-template-columns: minmax(0,1fr); gap: 4px; }
  .mmc-image-sheet-overlay .mmc-sheet-seed-pill { width: 100%; }
  .mmc-image-sheet-overlay .mmc-sheet-seed-mark { display: none; }
  .mmc-image-sheet-overlay .mmc-sheet-seed-pill .mmc-sheet-seed-input { flex: 1 1 10ch; padding-inline: .25em; }
  .mmc-image-sheet-overlay .mmc-sheet-seed-action { font-size: .85em; padding-inline: .45em; }
}

.mmc-image-sheet-overlay .mmc-sheet-output-grid {
  display: grid;
  gap: 5px;
  grid-column: 1/-1;
}

.mmc-image-sheet-overlay .mmc-sheet-output-grid .mmc-sheet-check {
  min-width: 0;
  padding: 5px 7px;
  border: 1px solid var(--sheet-line);
  border-radius: 7px;
  background: var(--sheet-bg);
}

.mmc-image-sheet-overlay .mmc-sheet-output-summary {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--sheet-muted);
  font-size: .9em;
  line-height: 1.3;
}

.mmc-image-sheet-overlay .mmc-sheet-output-summary svg { flex: none; color: var(--sheet-accent); }

@media(max-width:939px) {
  .mmc-image-sheet-overlay .mmc-sheet-settings-grid,
  .mmc-image-sheet-overlay .mmc-sheet-preview-rail {
    grid-template-columns: repeat(2,minmax(0,1fr));
  }
  .mmc-image-sheet-overlay .mmc-sheet-preview-rail { grid-column: 1/-1; align-items: start; }
}

@media(min-width:940px) and (max-height:880px) {
  .mmc-image-sheet-overlay .mmc-sheet-room:has([data-sheet-tab="settings"][aria-current="page"]) .mmc-sheet-head {
    padding-block: 6px;
  }
  .mmc-image-sheet-overlay .mmc-sheet-room:has([data-sheet-tab="settings"][aria-current="page"]) .mmc-sheet-tabs {
    padding-block: 4px;
  }
  .mmc-image-sheet-overlay .mmc-sheet-room:has([data-sheet-tab="settings"][aria-current="page"]) .mmc-sheet-foot {
    padding-block: 6px;
  }
  .mmc-image-sheet-overlay .mmc-sheet-room:has([data-sheet-tab="settings"][aria-current="page"]) .mmc-sheet-body {
    padding-block: 8px;
  }
  .mmc-image-sheet-overlay .mmc-sheet-settings-column { gap: 7px; }
  .mmc-image-sheet-overlay .mmc-sheet-settings-column .mmc-sheet-settings-card { padding: 8px; }
  .mmc-image-sheet-overlay .mmc-sheet-settings-column .mmc-sheet-fields { gap: 5px; }
  .mmc-image-sheet-overlay .mmc-sheet-settings-column .mmc-sheet-settings-card h3 { margin-bottom: 5px; }
  .mmc-image-sheet-overlay .mmc-sheet-settings-column :is(.mmc-sheet-preview-head,.mmc-sheet-render-head) h3 { margin: 0; }
  .mmc-image-sheet-overlay .mmc-sheet-preview-rail .mmc-sheet-render-media { height: clamp(145px,26dvh,300px); }
}

@media(min-width:1160px) and (max-height:880px) {
  .mmc-image-sheet-overlay .mmc-sheet-context-fields { grid-template-columns: repeat(2,minmax(0,1fr)); }
}

@media(max-width:730px) {
  .mmc-image-sheet-overlay .mmc-sheet-photo,.mmc-image-sheet-overlay .mmc-sheet-settings-grid,.mmc-image-sheet-overlay .mmc-sheet-results-head {
    grid-template-columns: 1fr;
  }
  .mmc-image-sheet-overlay .mmc-sheet-preview-rail { grid-template-columns: 1fr; }
  .mmc-image-sheet-overlay .mmc-sheet-gallery {
    grid-template-columns: repeat(2,minmax(0,1fr));
  }
  .mmc-image-sheet-overlay :is(.mmc-sheet-body,.mmc-sheet-tabs,.mmc-sheet-head,.mmc-sheet-foot) {
    padding-left: 12px;
    padding-right: 12px;
  }
  .mmc-image-sheet-overlay .mmc-sheet-photo {
    grid-template-rows: minmax(min(30dvh,160px),1fr) auto;
  }
}

@media(min-width:740px) and (min-height:580px) {
  .mmc-image-sheet-overlay .mmc-sheet-change-menu { width: min(1320px,100%); }
  .mmc-image-sheet-overlay :is(.mmc-sheet-expression-menu,.mmc-sheet-change-menu) { padding: 18px; gap: 12px; }
  .mmc-image-sheet-overlay :is(.mmc-sheet-expression-photo-row,.mmc-sheet-change-content) {
    grid-template-columns: minmax(260px, .9fr) minmax(0,1fr);
    gap: 16px;
  }
  .mmc-image-sheet-overlay :is(.mmc-sheet-expression-photo,.mmc-sheet-change-preview) { min-height: 164px; }
  .mmc-image-sheet-overlay :is(.mmc-sheet-expression-photo,.mmc-sheet-change-preview) img { height: min(44dvh,360px); }
  .mmc-image-sheet-overlay .mmc-sheet-expression-presets { grid-template-columns: repeat(4,minmax(0,1fr)); }
}

@media(max-width:370px) {
  .mmc-image-sheet-overlay .mmc-sheet-fields {
    grid-template-columns: 1fr;
  }
  .mmc-image-sheet-overlay .mmc-sheet-button {
    padding-inline: 9px;
  }
}

@media(max-width:490px) {
  .mmc-image-sheet-overlay .mmc-sheet-change-tabs { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .mmc-image-sheet-overlay .mmc-sheet-change-content { grid-template-columns: minmax(102px,.63fr) minmax(0,1fr); gap: 7px; }
  .mmc-image-sheet-overlay .mmc-sheet-change-media .mmc-sheet-button {
    padding-inline: 5px;
    font-size: .83em;
    line-height: 1.25;
  }
  .mmc-image-sheet-overlay .mmc-sheet-photo-library { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .mmc-image-sheet-overlay :is(.mmc-sheet-choice-dialog,.mmc-sheet-photo-menu,.mmc-sheet-prompt-menu) { padding: 9px; }
  .mmc-image-sheet-overlay .mmc-sheet-choice-option { padding: 5px; }
  .mmc-image-sheet-overlay .mmc-sheet-visual-views { gap: 2px; }
  .mmc-image-sheet-overlay .mmc-sheet-visual-view { padding: 1px; }
  .mmc-image-sheet-overlay .mmc-sheet-choice-option .mmc-sheet-visual-view small { font-size: .62em; }
  .mmc-image-sheet-overlay .mmc-sheet-choice-option .mmc-sheet-visual-label:has(+.mmc-sheet-visual-label-compact) { display: none; }
  .mmc-image-sheet-overlay .mmc-sheet-choice-option .mmc-sheet-visual-label-compact { display: inline; }
  .mmc-image-sheet-overlay .mmc-sheet-choice-option .mmc-sheet-visual-wide small { line-height: 1.08; }
}

@media(max-width:490px) and (max-height:520px) {
  .mmc-image-sheet-overlay .mmc-sheet-expression-menu { gap: 6px; }
  .mmc-image-sheet-overlay .mmc-sheet-expression-controls { gap: 5px; }
  .mmc-image-sheet-overlay .mmc-sheet-expression-controls textarea { min-height: 49px; }
  .mmc-image-sheet-overlay .mmc-sheet-expression-presets {
    grid-template-columns: repeat(2,minmax(0,1fr));
    max-height: min(26dvh,134px);
  }
  .mmc-image-sheet-overlay .mmc-sheet-expression-menu :is(.mmc-sheet-expression-presets,.mmc-sheet-expression-modes) .mmc-sheet-button { font-size: .82em; }
  .mmc-image-sheet-overlay .mmc-sheet-expression-slots { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); }
  .mmc-image-sheet-overlay .mmc-sheet-expression-slots .mmc-sheet-button { font-size: .78em; padding: 3px; }
  .mmc-image-sheet-overlay .mmc-sheet-expression-menu > .mmc-sheet-note { font-size: .78em; line-height: 1.25; }
  .mmc-image-sheet-overlay .mmc-sheet-expression-actions .mmc-sheet-button { font-size: .84em; padding-inline: 7px; }
  .mmc-image-sheet-overlay .mmc-sheet-expression-photo img { height: 82px; }
  .mmc-image-sheet-overlay .mmc-sheet-change-menu { gap: 8px; }
  .mmc-image-sheet-overlay .mmc-sheet-change-preview { min-height: 83px; }
  .mmc-image-sheet-overlay .mmc-sheet-change-preview img { height: 72px; }
  .mmc-image-sheet-overlay .mmc-sheet-prompt-body { gap: 6px; }
  .mmc-image-sheet-overlay .mmc-sheet-prompt-body pre { line-height: 1.4; }
  .mmc-image-sheet-overlay .mmc-sheet-prompt-references { gap: 2px 8px; font-size: .86em; line-height: 1.3; }
}

@media(max-height:490px) {
  .mmc-image-sheet-overlay .mmc-sheet-choice-dialog { gap: 6px; }
  .mmc-image-sheet-overlay .mmc-sheet-visual { padding: 3px; min-height: 34px; }
  .mmc-image-sheet-overlay .mmc-sheet-visual-view { grid-template-rows: 26px minmax(1.2em,auto); }
  .mmc-image-sheet-overlay .mmc-sheet-visual-view .mmc-sheet-figure { transform: scale(.8); }
  .mmc-image-sheet-overlay .mmc-sheet-choice-option-name { line-height: 1.2; }
  .mmc-image-sheet-overlay .mmc-sheet-choice-option-detail { font-size: .83em; line-height: 1.3; }
}
`;

export function installImageSheetStyles() {
  if (document.getElementById("mmc-image-sheet-style")) return;
  const style = document.createElement("style");
  style.id = "mmc-image-sheet-style";
  style.textContent = CSS;
  document.head.appendChild(style);
}
