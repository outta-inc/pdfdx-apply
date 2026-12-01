// PDF_DX 利用申込フォームの設定
// このファイルだけ書き換えれば、送信先や規約の版を変更できます。
window.APPLY_CONFIG = {
  // 申込内容の送信先URL（gas/Code.gs をデプロイしたウェブアプリのURLなど）。
  // 空のままだと送信は行わず、「申込書をPDFに保存して担当者へ送る」案内になります。
  endpoint: "",

  // endpoint が空のときに、PDFの提出先として画面に表示するメールアドレス（任意）。
  mailTo: "",

  // 固定表示する契約条件
  plan: "PDF_DX 製造現場DXプラン",
  payment: "銀行振込／月末締め・翌月末払い",

  // 同意対象の文書（版を更新したら、ここと terms.html / privacy.html / pdf/ を差し替える）
  termsVersion: "PDF_DX 利用規約（2026年10月4日更新版）",
  privacyVersion: "PDF_DX プライバシーポリシー（2026年11月15日更新版）"
};
