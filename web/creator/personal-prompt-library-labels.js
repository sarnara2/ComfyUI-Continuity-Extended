import { t, uiLocale } from "./i18n.js";

const words = {
  "Personal prompt library": ["개인 프롬프트 라이브러리","個人プロンプトライブラリ","个人提示词库"],
  "Replacement composer": ["교체 조합기","置換プロンプト作成","替换提示词组合器"],
  "Prompt tools": ["프롬프트 도구","プロンプトツール","提示词工具"],
  "Prompt cards": ["프롬프트 카드","プロンプトカード","提示词卡片"],
  "Add card": ["카드 추가","カードを追加","添加卡片"],
  "Add prompt": ["프롬프트 추가","プロンプトを追加","添加提示词"],
  "Prompts": ["프롬프트","プロンプト","提示词"],
  "Favorite cards": ["즐겨찾는 카드","お気に入りのカード","收藏的卡片"],
  "Favorite prompts": ["즐겨찾는 프롬프트","お気に入りのプロンプト","收藏的提示词"],
  "No cards yet.": ["아직 카드가 없습니다.","カードはまだありません。","暂无卡片。"],
  "No favorite cards.": ["즐겨찾는 카드가 없습니다.","お気に入りのカードはありません。","暂无收藏的卡片。"],
  "No prompts yet.": ["아직 프롬프트가 없습니다.","プロンプトはまだありません。","暂无提示词。"],
  "No favorite prompts.": ["즐겨찾는 프롬프트가 없습니다.","お気に入りのプロンプトはありません。","暂无收藏的提示词。"],
  "Create or select a card.": ["카드를 추가하거나 선택하세요.","カードを追加または選択してください。","请添加或选择卡片。"],
  "Edit card": ["카드 편집","カードを編集","编辑卡片"],
  "Edit prompt": ["프롬프트 편집","プロンプトを編集","编辑提示词"],
  "Favorite": ["즐겨찾기","お気に入り","收藏"],
  "Move up": ["위로 이동","上へ移動","上移"],
  "Move down": ["아래로 이동","下へ移動","下移"],
  "Title": ["제목","タイトル","标题"],
  "Prompt": ["프롬프트","プロンプト","提示词"],
  "Note": ["비고","メモ","备注"],
  "Choose thumbnail": ["이미지·영상 썸네일 선택","画像・動画のサムネイルを選ぶ","选择图片或视频缩略图"],
  "Remove thumbnail": ["썸네일 제거","サムネイルを削除","移除缩略图"],
  "Insert text": ["텍스트로 삽입","テキストとして挿入","插入文本"],
  "Insert chip": ["칩으로 삽입","チップとして挿入","插入标签块"],
  "Delete this card and its prompts?": ["이 카드와 카드 안의 프롬프트를 삭제할까요?","このカードと中のプロンプトを削除しますか？","删除此卡片和其中的提示词？"],
  "Delete this prompt?": ["이 프롬프트를 삭제할까요?","このプロンプトを削除しますか？","删除此提示词？"],
  "Discard unsaved edits?": ["저장하지 않은 편집을 버릴까요?","未保存の編集を破棄しますか？","放弃未保存的编辑？"],
  "Discard": ["편집 버리기","破棄","放弃"],
  "The saved item changed. Replace it with your edits?": ["저장된 항목이 변경되었습니다. 현재 편집한 내용으로 바꿀까요?","保存済みの項目が変更されました。現在の編集内容で置き換えますか？","已保存的项目发生变化。要用当前编辑内容替换吗？"],
  "Replace": ["바꾸기","置き換え","替换"],
  "The library changed. Reload it before saving.": ["라이브러리가 변경되었습니다. 다시 불러온 뒤 저장하세요.","ライブラリが変更されました。再読み込みしてから保存してください。","提示词库已更改。请重新加载后保存。"],
  "Reload library": ["라이브러리 다시 불러오기","ライブラリを再読み込み","重新加载提示词库"],
  "Could not load the prompt library.": ["프롬프트 라이브러리를 불러오지 못했습니다.","プロンプトライブラリを読み込めませんでした。","无法加载提示词库。"],
  "Could not save the prompt library.": ["프롬프트 라이브러리를 저장하지 못했습니다.","プロンプトライブラリを保存できませんでした。","无法保存提示词库。"],
  "Could not save the thumbnail.": ["썸네일을 저장하지 못했습니다.","サムネイルを保存できませんでした。","无法保存缩略图。"],
  "The selected field is no longer available.": ["선택한 입력란에 삽입할 수 없습니다.","選択した入力欄に挿入できません。","无法插入到所选输入框。"],
  "The selected item is no longer available.": ["선택한 항목이 더 이상 없습니다.","選択した項目は見つかりません。","所选项目已不存在。"],
  "Attach a thumbnail after selecting an image or a video.": ["이미지나 영상을 선택해 썸네일로 추가하세요.","画像または動画を選んでサムネイルに設定してください。","选择图片或视频作为缩略图。"],
};

export function libraryLabel(source) {
  const index = { ko: 0, ja: 1, zh: 2 }[uiLocale()];
  return words[source]?.[index] ?? t(source);
}

