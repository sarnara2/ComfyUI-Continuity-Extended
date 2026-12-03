// Folder previews describe supported files directly inside each directory.
const rows = [
  ["Set new location", "새 위치 지정", "場所を変更", "指定新位置"],
  ["Set new location for {name}", "{name} 폴더의 새 위치 지정", "{name} の新しい場所を指定", "为 {name} 指定新位置"],
  ["Checking files…", "파일 확인 중…", "ファイルを確認中…", "正在核对文件…"],
  ["Location updated: {name}", "{name} 폴더를 새 위치에 연결했습니다.", "{name} の場所を更新しました。", "已更新 {name} 的位置。"],
  ["No files matched. Kept the previous location for {name}.", "일치하는 파일이 없어 {name} 폴더의 기존 위치를 유지했습니다.", "一致するファイルがないため {name} の元の場所を保持しました。", "没有匹配的文件，已保留 {name} 的原位置。"],
  ["Verified files ({count})", "내용 일치 ({count})", "内容が一致 ({count})", "内容一致 ({count})"],
  ["Changed contents ({count})", "내용 다름 ({count})", "内容が異なる ({count})", "内容不同 ({count})"],
  ["Missing files ({count})", "파일 누락 ({count})", "見つからない ({count})", "文件缺失 ({count})"],
  ["No previous file fingerprint ({count})", "기존 내용 확인 불가 ({count})", "元の内容を確認できない ({count})", "无法核实原内容 ({count})"],
  ["No saved files to verify.", "비교할 기존 파일이 없습니다.", "比較する既存ファイルはありません。", "没有可供核对的原文件。"],
  ["Images", "이미지", "画像", "图像"],
  ["Videos", "영상", "動画", "视频"],
  ["Files in this folder", "이 폴더 안의 파일", "このフォルダー内のファイル", "此文件夹内的文件"],
  ["Open folder {name}", "{name} 폴더 열기", "フォルダー {name} を開く", "打开文件夹 {name}"],
  ["Folder unavailable", "폴더를 불러올 수 없음", "フォルダーを読み込めません", "无法读取文件夹"],
  ["No supported files", "지원하는 파일 없음", "対応するファイルなし", "没有支持的文件"],
  ["File scan limit reached; counts may be incomplete.", "조회 한도에 도달해 일부 파일은 개수에 포함되지 않을 수 있습니다.", "読み取り上限に達したため、一部のファイルが件数に含まれない場合があります。", "已达到扫描上限，文件数量可能不完整。"],
  ["Direct files only; subfolders are not included.", "이 폴더에 직접 들어 있는 파일만 셉니다. 하위 폴더는 포함하지 않습니다.", "このフォルダー直下のファイルのみ数えます。サブフォルダーは含みません。", "仅统计此文件夹直属的文件，不包括子文件夹。"],
];

export const folderPreviewKo = Object.fromEntries(rows.map(([key, ko]) => [key, ko]));
export const folderPreviewJa = Object.fromEntries(rows.map(([key, , ja]) => [key, ja]));
export const folderPreviewZh = Object.fromEntries(rows.map(([key, , , zh]) => [key, zh]));
