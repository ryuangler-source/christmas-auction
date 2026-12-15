// 日本語 / 英語の切り替え
export type Lang = 'ja' | 'en';

const LANG_KEY = 'xmas-auction-lang';

const ja = {
  // メニュー・共通
  'nav.create': 'ゲームを作る',
  'nav.play': 'ゲームに参加する',
  'nav.login': 'ログイン / 新規登録',
  'nav.language': 'Language',
  'menu.open': 'メニュー',
  'menu.close': 'メニューを閉じる',
  'account.signedOut': 'ログイン',
  'account.logout': 'ログアウト',
  'account.notConfigured': 'ログイン機能はまだ設定されていません',

  // ログイン
  'login.title': 'アカウント',
  'login.lead': 'ゲームを作るにはログインしてください',
  'login.google': 'Googleでログイン',
  'login.or': 'または メールアドレスで',
  'login.name': '表示名',
  'login.email': 'メールアドレス',
  'login.password': 'パスワード(6文字以上)',
  'login.signin': 'ログイン',
  'login.signup': 'アカウント登録',
  'login.toSignup': 'アカウントをお持ちでない方は こちらから登録',
  'login.toSignin': 'すでにアカウントをお持ちの方は こちらからログイン',
  'login.welcome': 'ようこそ、{name} さん',
  'login.loggedOut': 'ログアウトしました',
  'login.err.email': 'メールアドレスが正しくありません',
  'login.err.inUse': 'このメールアドレスはすでに登録されています',
  'login.err.weak': 'パスワードは6文字以上にしてください',
  'login.err.wrong': 'メールアドレスまたはパスワードが違います',
  'login.err.popup': 'ログイン画面が閉じられました',
  'login.err.domain': 'このサイトのドメインがFirebaseで許可されていません',
  'login.err.other': 'ログインできませんでした({code})',
  'login.err.name': '表示名を入力してください',

  // 作成者ページ
  'host.namePh': '例:クリスマス会 2026',
  'host.moneyPh': '各プレイヤーの所持金',
  'host.codePh': '6文字',
  'host.regen': '自動作成',
  'host.open': '参加者の受付を始めます',
  'host.openBtn': '受付開始',
  'host.startBtn': 'スタート',
  'label.gameName': 'ゲーム名',
  'label.gameAssets': '所持金',
  'label.gameCode': 'ゲームコード',
  'label.goods': '商品',
  'label.price': '最低価格',
  'join.title': 'ゲームコード',
  'game.sold': '落札！',
  'game.noBid': '流札',
  'game.pass': '見送る',
  'host.tag.pass': '見送り',
  'host.itemPh': '商品名',
  'host.pricePh': '最低価格',
  'host.addItem': '商品を追加',
  'host.delete': '削除',
  'host.photo': '写真',
  'host.addPhoto': '写真を追加',
  'host.removePhoto': '写真を削除',
  'host.err.image': '画像を読み込めませんでした',
  'host.err.storage': '写真が多すぎて端末に保存できませんでした(ゲームは続けられます)',
  'host.err.name': 'Game Name を入力してください',
  'host.err.money': 'Game Assets(所持金)を入力してください',
  'host.err.code': 'Game Code は{n}文字の英数字にしてください',
  'host.err.items': '商品を1つ以上登録してください',
  'host.err.tooHigh': '「{item}」の最低価格が所持金を超えています',
  'host.status.open': '参加受付中',
  'host.status.connecting': '接続中…',
  'host.err.codeInUse': 'このゲームコードは他のゲームで使用中です。別のコードにしてください。',
  'host.err.network': '通信サーバーに接続できません。再接続しています…',
  'host.err.other': '通信エラー: {type}',
  'host.joined': '{n}人が参加中',
  'host.tellCode': '参加者はこのコードを入力してください',
  'host.joinPage': '参加ページ：',
  'host.players': '参加者({n}人)',
  'host.noPlayers': 'まだ誰も参加していません。参加者がコードを入力するとここに表示されます。',
  'host.recreate': 'ゲームを作り直す',
  'host.sellNow': 'ここで落札にする',
  'host.noSale': '流札にする',
  'host.next': '次の商品へ',
  'host.showResults': '結果を表示',
  'host.passCount': '見送った人：{a} / {b}人(全員が見送ると自動的に落札)',
  'host.playersTitle': '参加者',
  'host.col.name': '名前',
  'host.col.state': '状態',
  'host.col.money': '所持金',
  'host.tag.off': '離脱',
  'host.tag.lead': '最高入札',
  'host.endAndRecreate': 'ゲームを終了して作り直す',
  'host.newGame': '新しいゲームを作る',
  'host.confirmReset': 'もう一度押すと現在のゲームを終了します',
  'host.by': '作成者：{name}',

  // 参加者
  'join.namePh': 'あなたの名前(ニックネーム)',
  'join.submit': '参加する',
  'join.hint': '作成者から伝えられた6文字のコードを入力してください',
  'join.codeAria': 'コード{n}文字目',
  'join.err.code': '6文字のゲームコードを入力してください',
  'join.err.name': '名前を入力してください',
  'join.connectingTo': 'ゲーム {code} に接続しています',
  'join.stage.server': '通信サーバーに接続しています…',
  'join.stage.host': '作成者のブラウザに接続しています…',
  'join.stage.slow': '時間がかかっています。作成者のページが開いたままか、通信環境を確認してください。自動で再試行しています…',
  'join.cancel': 'やめる',
  'join.joined': '「{game}」に参加しました',
  'join.lost': '接続が切れました。再接続しています…',
  'join.notFound': 'ゲームが見つかりません。コードを確認してください。',
  'join.welcome': 'ようこそ、{name} さん',
  'join.money': '所持金 {money}',
  'join.waitStart': '作成者が START を押すとオークションが始まります',
  'join.items': '出品される商品({n}点)',
  'join.min': '最低 {price}',
  'join.players': '参加者({n}人)',
  'join.reconnecting': '再接続中…',
  'join.leave': '退出する',
  'join.offline': '接続が切れています',
  'join.another': '別のゲームに参加する',

  // ゲーム画面
  'game.amountAria': '入札金額',
  'game.nowPrice': '現在価格',
  'game.bidLabel': '入札額',
  'game.bidBtn': '入札',
  'game.highest': '現在の最高額',
  'game.minimum': '最低価格',
  'game.youLead': '👑 あなたが最高入札者です',
  'game.leader': '最高入札：<b>{name}</b> さん',
  'game.noBids': 'まだ入札はありません',
  'game.youWon': 'あなたが落札しました！',
  'game.wonBy': '{name} さんが落札',
  'game.unsold': '入札がなかったため流札です',
  'game.wallet': '所持金',
  'game.wonItems': '落札した商品：{items}',
  'game.sep': '、',

  // 結果
  'res.ended': '「{game}」のオークションが終了しました',
  'res.yours': '{name} さんの結果',
  'res.left': '残り {money}',
  'res.none': '落札した商品はありません',
  'res.results': '落札結果',
  'res.col.item': '商品',
  'res.col.winner': '落札者',
  'res.col.price': '落札価格',
  'res.unsold': '流札',
  'res.balances': '参加者の残高',
  'res.col.spent': '使った金額',
  'res.col.left': '残り',

  // 入札エラー(作成者から送られるコード)
  'err.notBidding': '今は入札できません。',
  'err.noPlayer': '参加者が見つかりません。',
  'err.invalid': '金額を正しく入力してください。',
  'err.youLead': 'あなたが現在の最高入札者です。',
  'err.belowMin': '最低価格 {price} 以上で入札してください。',
  'err.notHigher': '現在価格 {price} より高い金額を入力してください。',
  'err.noMoney': '所持金({money})が足りません。',
  'err.nameTaken': 'その名前はすでに使われています。別の名前にしてください。',
  'err.started': 'ゲームはすでに始まっています。',
  'err.noName': '名前を入力してください。',
};

export type MsgKey = keyof typeof ja;

const en: Record<MsgKey, string> = {
  'nav.create': 'Create game',
  'nav.play': 'Play game',
  'nav.login': 'Log in / Sign up',
  'nav.language': 'Language',
  'menu.open': 'Menu',
  'menu.close': 'Close menu',
  'account.signedOut': 'Log in',
  'account.logout': 'Log out',
  'account.notConfigured': 'Login is not set up yet',

  'login.title': 'Account',
  'login.lead': 'Log in to create a game',
  'login.google': 'Sign in with Google',
  'login.or': 'or with email',
  'login.name': 'Display name',
  'login.email': 'Email',
  'login.password': 'Password (6+ characters)',
  'login.signin': 'Log in',
  'login.signup': 'Sign up',
  'login.toSignup': "Don't have an account? Sign up",
  'login.toSignin': 'Already have an account? Log in',
  'login.welcome': 'Welcome, {name}',
  'login.loggedOut': 'Logged out',
  'login.err.email': 'Invalid email address',
  'login.err.inUse': 'This email is already registered',
  'login.err.weak': 'Password must be at least 6 characters',
  'login.err.wrong': 'Wrong email or password',
  'login.err.popup': 'The sign-in window was closed',
  'login.err.domain': 'This domain is not authorized in Firebase',
  'login.err.other': 'Could not log in ({code})',
  'login.err.name': 'Please enter a display name',

  'host.namePh': 'e.g. Christmas Party 2026',
  'host.moneyPh': 'Starting money per player',
  'host.codePh': '6 characters',
  'host.regen': 'Generate',
  'host.open': 'Start accepting players',
  'host.openBtn': 'OPEN',
  'host.startBtn': 'START',
  'label.gameName': 'Game Name',
  'label.gameAssets': 'Game Assets',
  'label.gameCode': 'Game Code',
  'label.goods': 'Goods',
  'label.price': 'Price',
  'join.title': 'Game-Code',
  'game.sold': 'Sold!',
  'game.noBid': 'No Bid',
  'game.pass': 'Pass',
  'host.tag.pass': 'Passed',
  'host.itemPh': 'Item name',
  'host.pricePh': 'Minimum price',
  'host.addItem': 'Add item',
  'host.delete': 'Delete',
  'host.photo': 'Photo',
  'host.addPhoto': 'Add photo',
  'host.removePhoto': 'Remove photo',
  'host.err.image': 'Could not read the image',
  'host.err.storage': 'Too many photos to save on this device (the game still works)',
  'host.err.name': 'Please enter a Game Name',
  'host.err.money': 'Please enter Game Assets (starting money)',
  'host.err.code': 'Game Code must be {n} letters or digits',
  'host.err.items': 'Please add at least one item',
  'host.err.tooHigh': 'The minimum price of "{item}" exceeds the starting money',
  'host.status.open': 'Accepting players',
  'host.status.connecting': 'Connecting…',
  'host.err.codeInUse': 'This game code is already in use. Please choose another one.',
  'host.err.network': 'Cannot reach the server. Reconnecting…',
  'host.err.other': 'Connection error: {type}',
  'host.joined': '{n} joined',
  'host.tellCode': 'Players enter this code to join',
  'host.joinPage': 'Join page: ',
  'host.players': 'Players ({n})',
  'host.noPlayers': 'No one has joined yet. Players appear here once they enter the code.',
  'host.recreate': 'Start over',
  'host.sellNow': 'Sell now',
  'host.noSale': 'No sale',
  'host.next': 'Next item',
  'host.showResults': 'Show results',
  'host.passCount': 'Passed: {a} / {b} (sold automatically when everyone passes)',
  'host.playersTitle': 'Players',
  'host.col.name': 'Name',
  'host.col.state': 'Status',
  'host.col.money': 'Money',
  'host.tag.off': 'Left',
  'host.tag.lead': 'Top bid',
  'host.endAndRecreate': 'End game and start over',
  'host.newGame': 'Create a new game',
  'host.confirmReset': 'Press again to end the current game',
  'host.by': 'Host: {name}',

  'join.namePh': 'Your name (nickname)',
  'join.submit': 'Join',
  'join.hint': 'Enter the 6-character code from the host',
  'join.codeAria': 'Code character {n}',
  'join.err.code': 'Please enter the 6-character game code',
  'join.err.name': 'Please enter your name',
  'join.connectingTo': 'Connecting to game {code}',
  'join.stage.server': 'Connecting to the server…',
  'join.stage.host': "Connecting to the host's browser…",
  'join.stage.slow': "This is taking a while. Make sure the host's page is still open and check your connection. Retrying automatically…",
  'join.cancel': 'Cancel',
  'join.joined': 'Joined "{game}"',
  'join.lost': 'Connection lost. Reconnecting…',
  'join.notFound': 'Game not found. Please check the code.',
  'join.welcome': 'Welcome, {name}',
  'join.money': 'Money {money}',
  'join.waitStart': 'The auction begins when the host presses START',
  'join.items': 'Items up for auction ({n})',
  'join.min': 'Min {price}',
  'join.players': 'Players ({n})',
  'join.reconnecting': 'Reconnecting…',
  'join.leave': 'Leave',
  'join.offline': 'You are offline',
  'join.another': 'Join another game',

  'game.amountAria': 'Bid amount',
  'game.nowPrice': 'Current Price',
  'game.bidLabel': 'New Bid',
  'game.bidBtn': 'Bid',
  'game.highest': 'Highest bid',
  'game.minimum': 'Minimum price',
  'game.youLead': '👑 You are the highest bidder',
  'game.leader': 'Highest bid: <b>{name}</b>',
  'game.noBids': 'No bids yet',
  'game.youWon': 'You won!',
  'game.wonBy': 'Won by {name}',
  'game.unsold': 'No bids, so the item went unsold',
  'game.wallet': 'Money',
  'game.wonItems': 'Won: {items}',
  'game.sep': ', ',

  'res.ended': 'The "{game}" auction has ended',
  'res.yours': "{name}'s results",
  'res.left': '{money} left',
  'res.none': 'You did not win any items',
  'res.results': 'Results',
  'res.col.item': 'Item',
  'res.col.winner': 'Winner',
  'res.col.price': 'Price',
  'res.unsold': 'Unsold',
  'res.balances': 'Balances',
  'res.col.spent': 'Spent',
  'res.col.left': 'Left',

  'err.notBidding': 'Bidding is closed right now.',
  'err.noPlayer': 'Player not found.',
  'err.invalid': 'Please enter a valid amount.',
  'err.youLead': 'You are already the highest bidder.',
  'err.belowMin': 'Bid at least the minimum price of {price}.',
  'err.notHigher': 'Bid more than the current price of {price}.',
  'err.noMoney': 'Not enough money ({money}).',
  'err.nameTaken': 'That name is already taken. Please choose another.',
  'err.started': 'The game has already started.',
  'err.noName': 'Please enter your name.',
};

const dict: Record<Lang, Record<MsgKey, string>> = { ja, en };

function detect(): Lang {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved === 'ja' || saved === 'en') return saved;
  return navigator.language.toLowerCase().startsWith('ja') ? 'ja' : 'en';
}

let current: Lang = detect();
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  localStorage.setItem(LANG_KEY, lang);
  document.documentElement.lang = lang;
  listeners.forEach((fn) => fn());
}

export function onLangChange(fn: () => void): void {
  listeners.add(fn);
}

/** 翻訳。{name} のような部分を params で置き換える(値はそのまま入るので HTML に入れる場合は事前にエスケープする) */
export function t(key: MsgKey, params: Record<string, string | number> = {}): string {
  const s = dict[current][key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in params ? String(params[k]) : `{${k}}`));
}

document.documentElement.lang = current;

/** 作成者から届いたエラーを自分の言語で表示(数値は 1,000 形式にする) */
export function tErr(e: { key: MsgKey; params?: Record<string, number | string> }): string {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(e.params ?? {})) params[k] = typeof v === 'number' ? v.toLocaleString('en-US') : v;
  return t(e.key, params);
}
