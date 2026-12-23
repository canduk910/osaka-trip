// 일정·준비 데이터와 "지금 / 다음" 계산. 화면은 건드리지 않는다.
// itinerary.html의 시간표와 같은 내용이다. 한쪽을 고치면 `node --test tests/*.test.mjs`로 맞는지 확인한다.
// id는 체크 상태를 저장하는 열쇠라서 배포한 뒤에는 바꾸지 않는다.
(() => {
  const MINUTE = 60000;
  const DAY = 24 * 60 * MINUTE;
  const LEAVE_WINDOW = 120 * MINUTE; // 나설 시각은 두 시간 전부터 보여 준다.
  const FIRST_DAY = Date.parse('2027-01-31T00:00:00+09:00');
  const DATES = ['1월 31일 일요일', '2월 1일 월요일', '2월 2일 화요일', '2월 3일 수요일'];

  // 구글맵 장소: [검색어, 장소 ID]. ID가 있어야 같은 이름의 다른 곳이 열리지 않는다.
  // 공개 저장소라 숙소 이름은 적지 않고, 숙소와 이어진 난카이 난바역(namba)을 출발·도착점으로 쓴다.
  const PLACES = {
    icn: ['인천국제공항 제2여객터미널', 'ChIJ7TZN-XaQezUR0UAqfjDR5eU'],
    lucua: ['LUCUA SOUTH', 'ChIJy1pGdo3mAGARRQ55GC82-8U'],
    kix: ['関西国際空港 第1ターミナル', 'ChIJ9_rNIxO5AGARiI-QjZ-ncfE'],
    namba: ['南海 難波駅', 'ChIJpdNZi2vnAGARJ8KqytmSHXw'],
    kixst: ['関西空港駅', 'ChIJ1wO5URO5AGARXZucj1YFJhI'],
    umeda: ['大阪メトロ 梅田駅', 'ChIJn4vpbZLmAGARowXiCNcGP94'],
    daimaru: ['大丸 心斎橋店', 'ChIJZ-xhShHnAGARHwpJWTM60q0'],
    dx: ['ポケモンセンターオーサカDX', 'ChIJiZ8OQInnAGART2BGEGqySKk'],
    ebisu: ['戎橋 道頓堀', 'ChIJdyYZhBPnAGARPF9WeVTYbZM'],
    t4: ['谷町四丁目駅', 'ChIJm2-JOzDnAGARI0zgtwXdhOE'],
    castle: ['大阪城天守閣', 'ChIJJ_AZutLgAGARwYqBzSs8DkM'],
    tennoji: ['天王寺駅', 'ChIJeUXU_fDdAGARfpqsE9nAtpA'],
    harukas: ['ハルカス300', 'ChIJ3eA7J_DdAGARil7_EwUaR_I'],
    tsuten: ['通天閣', 'ChIJ_0Lgd2DnAGARV0X03lbPy-U'],
    donki: ['MEGAドン・キホーテ 新世界店', 'ChIJo2euN2DnAGAR8ilASZl6hR0'],
    nabeya: ['すき焼き 鍋物 なべや 天下茶屋北2-6-5', 'ChIJJduvTYndAGARjTk0ttU8__w'],
    hagi: ['萩ノ茶屋駅', 'ChIJ1QOfU4jdAGARC0ssjL7VQ4U'],
    onamba: ['大阪難波駅', 'ChIJS5Bp-xLnAGARY0sWE2da7Zs'],
    ucity: ['ユニバーサルシティ駅', 'ChIJ22Wv3JDoAGARhZhBOYKos0Q'],
    usj: ['ユニバーサル・スタジオ・ジャパン', 'ChIJXeLVg9DgAGARqlIyMCX-BTY'],
    wonder: ['ユニバーサル・ワンダーランド', 'ChIJL02GkpToAGAReXIxYDbqRr0'],
    snoopy: ['スヌーピー・バックロット・カフェ', 'ChIJe0vaVJHoAGAR9ctnddyDJAg'],
    potter: ['ハリー・ポッター・アンド・ザ・フォービドゥン・ジャーニー', 'ChIJGf38cC7pAGARQQhs6KAmJeU'],
    minion: ['ミニオン・ハチャメチャ・ライド', 'ChIJQ_G86JLoAGARrH8n3sXqOKw'],
    conan: ['名探偵コナン 4-D ライブ・ショー', 'ChIJRyjFWQDpAGARQnILsuy23aM'],
    nintendo: ['スーパー・ニンテンドー・ワールド', 'ChIJz-LsAcXpAGARpe9h1pevCqs'],
    kart: ['マリオカート クッパの挑戦状', 'ChIJlYpf8CrpAGARDXyFHiCdxxI'],
    yoshi: ['ヨッシー・アドベンチャー', 'ChIJz2dhPqXpAGAReBKtBT8e09o'],
    walk: ['ユニバーサル・シティウォーク大阪', 'ChIJ5REkyZboAGARtRRpDc4_RMs'],
    denden: ['日本橋 でんでんタウン', 'ChIJv6w_-2fnAGARH2p9wbwos3c'],
    sumi: ['住吉大社', 'ChIJAQB8xrvnAGARgh8ATf4d9ac'],
    hozenji: ['法善寺 水掛不動尊', 'ChIJa3R_vhTnAGAR8h3nMmemmEI'],
    museum: ['大阪歴史博物館', 'ChIJR5zaJTLnAGARyuJ_yX2DhOk'],
    miraiza: ['ミライザ大阪城', 'ChIJpfdaFM3gAGARi9vNphsPBN0'],
    joterrace: ['JO-TERRACE OSAKA', 'ChIJ342Azc_gAGARbj2TEw7tkA4'],
    natura: ['イタリアンダイニング NATURA', 'ChIJXcpxK87gAGARI78Jk5yROZI'],
    castlest: ['大阪城公園駅', 'ChIJ0V0ngc_gAGARYlH4qd7-N_c'],
    qsmall: ['あべのキューズモール', 'ChIJf7da8PHdAGARh2TXdoPIlYk'],
    dobutsu: ['大阪メトロ 動物園前駅', 'ChIJTXqq84rdAGARRGeIee0S7yw'],
    sennariya: ['千成屋珈琲', 'ChIJa3OsyYrdAGARpyxFpBM59Qc'],
    parlor: ['南海パーラー', 'ChIJQSRsfmznAGARLx4yB7lHvog'],
    hogsmeade: ['ウィザーディング・ワールド・オブ・ハリー・ポッター', 'ChIJi5W1KZXoAGARuGmq8dQm0l4'],
    takopa: ['TAKOPA ユニバーサルシティウォーク大阪', 'ChIJRYgt0JboAGAROuYTdR2SqOg'],
    yasaka: ['難波八阪神社', 'ChIJQVW9eXLnAGARn-pUdRl0w4A'],
    joshin: ['ジョーシン スーパーキッズランド本店', 'ChIJFzfO42fnAGARFUPA3T3woPk'],
    potato: ['スーパーポテト レトロ館 オタロード店', 'ChIJhcsYtGnnAGARAdlB4rx2vc8'],
    jiyuken: ['自由軒 難波本店', 'ChIJsUhGQWvnAGAR0R_XRzz1EQU'],
    rikuro: ['りくろーおじさんの店 なんば本店', 'ChIJK2A0qGznAGARxPHcddHFYYA'],
    parks: ['なんばパークス', 'ChIJ9RFkRWnnAGARZh-hyWjBhtg'],
    cafec: ['ベーカリーカフェC なんばシティ店', 'ChIJ0UcqXQDnAGAR6V_imHUdon4'],
    crab: ['かに道楽 道頓堀本店', 'ChIJVVVFgBPnAGARLbCliBbVOI8'],
    shinima: ['新今宮駅', 'ChIJT5CUH2LnAGARQfCNGTArgcg'],
    janjan: ['串かつじゃんじゃん 新世界本店', 'ChIJqxsoD2DnAGARrAkVih28wCs'],
    ward: ['浪速区役所', 'ChIJQyU4-m7nAGARDV4zMU9XtC4'],
    pocket: ['デザインポケット 大阪本店', 'ChIJjbwNsGvnAGAR5seW2HnTdA4'],
    sachi: ['さち福やCAFE なんばCITY店', 'ChIJbVgbST3nAGAR9LNcqypOuT4'],
    shiro: ['しろきつね なんばCITY店', 'ChIJIRfw7gLnAGARMGn89Z62Wzo'],
    doria: ['神戸元町ドリア あべのハルカスダイニング店', 'ChIJNc8Eb9TdAGARSfTK6EKiQsg'],
  };
  const query = (name, key) => `${name}=${encodeURIComponent(PLACES[key][0])}&${name}_place_id=${PLACES[key][1]}`;
  const map = (key) => `https://www.google.com/maps/search/?api=1&${query('query', key)}`;
  // from이 null이면 구글맵이 지금 있는 곳에서 길을 찾는다. 어디서 오는지 정해지지 않은 길에 쓴다.
  const route = (mode, how) => (from, to, label) => ({
    how,
    label,
    url: `https://www.google.com/maps/dir/?api=1&${from ? `${query('origin', from)}&` : ''}${query('destination', to)}&travelmode=${mode}`,
  });
  const walk = route('walking', '걷기');
  const train = route('transit', '전철');
  const taxi = route('driving', '택시');

  // time은 화면에 보이는 표현, start·end는 계산에 쓰는 시각(일본·한국 공통, UTC+9)이다.
  // leave: 못 미루는 약속에 맞추려면 나서야 하는 시각과 할 일.
  // look: 그곳에 있는 동안 홈에 띄울 '지금 볼 것' 한 문장과, 이어지는 여행지(sights) id, 그곳에서 나오는 시각.
  // short: 늦었을 때 먼저 줄이는 방법. drop: 그래도 모자랄 때 빼는 순서(없으면 빼지 않는다).
  // rain: 비 오는 날 대신 할 일. 화면에서 '비 오는 날'을 누르면 남은 일정의 제목·설명·지도·경로가 이것으로 바뀐다.
  //   inside: 들어가면 비를 맞지 않는 곳. 들어가 있을 때 누르면 바꾸지 않는다.
  // unbooked: 나베야 예약이 안 된 날 대신 할 일. '나베야 예약이 안 됐어요'를 누르면 rain과 같은 방식으로 바뀐다.
  //   경로를 적지 않으면 가는 길은 원래 일정과 같다.
  // folds: 같은 곳에 그대로 있으니 바뀐 뒤에도 접어 둔 글과 지도를 남긴다.
  // without: 앞 일정을 빼거나 비 때문에 다른 곳에 있었으면 출발점이 달라진다. [앞 일정 id, 그때 쓸 경로].
  const items = [
    { id: 'd1-airport', day: 1, time: '06:50', start: '06:50', title: '인천공항 제2터미널 도착', mapUrl: map('icn') },
    { id: 'd1-lucua-ticket', day: 1, time: '08:00', start: '08:00', title: '루쿠아 사우스 정리권 받기', mapUrl: map('lucua') },
    { id: 'd1-flight', day: 1, time: '08:50~10:45', start: '08:50', end: '10:45', title: 'KE723 인천 → 간사이', mapUrl: map('kix'),
      leave: ['08:20', '탑승구로 가요'] },
    { id: 'd1-rapit', day: 1, time: '11:30~12:45', start: '11:30', end: '12:45', title: '12:05 라피트로 난바', mapUrl: map('kixst'),
      look: ['출발하고 첫 5분, 머리 위로 자동차가 달려요', 'rapit'],
      leave: ['11:50', '승강장으로 가요'], short: '12:00까지 휴대폰에서 12:35로 바꿔요. 못 바꿨으면 먼저 오는 공항급행(12:09, 12:26)을 타요',
      routes: [train('kix', 'namba', '간사이공항 → 난카이 난바')] },
    { id: 'd1-lunch', day: 1, time: '12:45~14:00', start: '12:45', end: '14:00', title: '짐 맡기고 늦은 점심', mapUrl: map('sachi') },
    { id: 'd1-umeda', day: 1, time: '14:00~14:30', start: '14:00', end: '14:30', title: '미도스지선으로 우메다', mapUrl: map('umeda'),
      routes: [train('namba', 'lucua', '난바 → 루쿠아 사우스')] },
    { id: 'd1-lucua', day: 1, time: '14:30~15:50', start: '14:30', end: '15:50', title: '루쿠아 사우스 포켓몬센터·닌텐도', mapUrl: map('lucua'),
      drop: 1, short: '닌텐도와 포켓몬센터 가운데 한 곳만 봐요' },
    { id: 'd1-shinsaibashi', day: 1, time: '15:50~16:20', start: '15:50', end: '16:20', title: '미도스지선으로 신사이바시', mapUrl: map('daimaru'),
      without: ['d1-lucua', [train(null, 'daimaru', '지금 있는 곳 → 다이마루 신사이바시')]],
      routes: [train('lucua', 'daimaru', '루쿠아 사우스 → 다이마루 신사이바시')] },
    { id: 'd1-pokemon-dx', day: 1, time: '16:20~17:10', start: '16:20', end: '17:10', title: '포켓몬센터 오사카 DX', mapUrl: map('dx'),
      look: ['나갈 때 1층 문 위에서 공작새를 찾아요'],
      drop: 2, short: '30분만 보고 나와요' },
    { id: 'd1-dotonbori', day: 1, time: '17:30~19:15', start: '17:30', end: '19:15', title: '도톤보리 저녁과 호젠지', mapUrl: map('ebisu'),
      look: ['커다란 게의 다리가 움직이는지 봐요', 'dotonbori'],
      short: '줄이 25분을 넘으면 551 만두를 포장해 숙소에서 먹어요',
      rain: { title: '난바CITY 시로키츠네에서 저녁', note: '다이마루 지하에서 미도스지선을 한 정거장 타고 난바로 와요. 숙소와 이어진 난바CITY 남관 1층이고 주문은 21:30까지예요. 아이는 우동이나 어린이 메뉴, 어른은 큰 새우튀김덮밥을 먹어요. 점심을 여기서 먹었으면 본관 지하 1층 사치후쿠야로 가요.', mapUrl: map('shiro'), routes: [train(null, 'shiro', '지금 있는 곳 → 시로키츠네')] },
      routes: [walk('daimaru', 'ebisu', '다이마루 → 도톤보리 에비스바시'), walk('ebisu', 'hozenji', '에비스바시 → 호젠지')] },
    { id: 'd1-rest', day: 1, time: '19:15 이후', start: '19:15', title: '숙소에서 쉬기', mapUrl: map('namba'),
      without: ['d1-dotonbori'],
      routes: [walk('hozenji', 'namba', '호젠지 → 난바 숙소')] },

    { id: 'd2-tanimachi', day: 2, time: '09:00~10:00', start: '09:00', end: '10:00', title: '난바 출발, 오사카성으로', mapUrl: map('t4'),
      rain: { title: '난바 출발, 역사박물관으로', note: '박물관은 9:30에 열어요. 09:10에 천천히 나서면 기다리지 않아요. 타니마치욘초메역 9번 출구로 나오면 바로 앞이에요.', mapUrl: map('museum'), routes: [train('namba', 't4', '난바 → 타니마치욘초메'), walk('t4', 'museum', '타니마치욘초메역 → 역사박물관')] },
      routes: [train('namba', 't4', '난바 → 타니마치욘초메'), walk('t4', 'castle', '타니마치욘초메역 → 천수각')] },
    { id: 'd2-castle', day: 2, time: '10:00~11:30', start: '10:00', end: '11:30', title: '오사카성 천수각', mapUrl: map('castle'),
      look: ['맨 위 8층부터 걸어 내려오며 봐요', 'castle'],
      short: '미라이자에서 쉬지 않고 바로 역 쪽으로 걸어요',
      rain: { title: '오사카역사박물관', note: '어른은 600엔, 아이는 무료예요. 10층 창밖으로 오사카성을 보고, 내려오면서 분라쿠 인형 머리를 움직이고 토기 퍼즐을 맞춰요. 11:00에 나와요. 오사카성에 있다가 왔으면 11:30까지 봐도 돼요.', mapUrl: map('museum'), routes: [walk(null, 'museum', '지금 있는 곳 → 역사박물관')], inside: true } },
    { id: 'd2-lunch', day: 2, time: '11:30~13:30', start: '11:30', end: '13:30', title: '조테라스 점심, 환상선으로 덴노지', mapUrl: map('joterrace'),
      rain: { title: '하루카스 13층에서 도리아 점심', note: '타니마치선으로 덴노지에 가서 고베 모토마치 도리아로 가요. 박물관에서는 30분, 오사카성에서는 45분쯤 걸려요. 쉬는 날이면 같은 층의 다른 가게로 가요. 아이 도리아는 440엔부터이고 주스와 함께 나와요. 다 먹으면 13:30을 기다리지 말고 바로 16층 매표소로 가요.', mapUrl: map('doria'), routes: [train(null, 'tennoji', '지금 있는 곳 → 덴노지')], inside: true },
      routes: [walk('castle', 'joterrace', '천수각 → 조테라스'), train('castlest', 'tennoji', '오사카조코엔 → 덴노지')] },
    { id: 'd2-harukas', day: 2, time: '13:30~15:00', start: '13:30', end: '15:00', title: '하루카스 300 전망대', mapUrl: map('harukas'),
      look: ['창밖에서 아침에 다녀온 오사카성을 찾아요', 'harukas'],
      drop: 2, short: '표를 샀으면 환불이 안 되니 40분만 보고 내려와요',
      rain: { title: '전망이 안 보이면 실내 놀이터', note: '16층 매표소에서 전망이 보이는지 먼저 물어봐요. 표를 이미 샀으면 환불이 안 되니 올라가서 60층 색칠 자리에서 놀아요. 표가 없고 전망도 안 보이면 큐즈몰 2층 토이로 파크(TOYLO PARK)에서 14:40까지 놀아요. 어른 한 사람과 아이가 한 시간에 2,000엔이고, 한 시간 반이 넘으면 하루권 2,700엔이 싸요. 가족 등록비 600엔은 따로 내요. 가는 길에 공식 사이트에서 이메일이나 LINE으로 등록해요. 안에 화장실이 없으니 먼저 다녀와요.', mapUrl: map('qsmall'), routes: [walk('harukas', 'qsmall', '하루카스 → 큐즈몰')], inside: true },
      routes: [walk('tennoji', 'harukas', '덴노지역 → 하루카스 300')] },
    { id: 'd2-donki', day: 2, time: '15:00~15:55', start: '15:00', end: '15:55', title: '한 정거장 타고 메가돈키호테', mapUrl: map('donki'),
      look: ['15:45까지 계산을 마치면 옛날 오락실에 들러요', 'shinsekai', '15:50'],
      drop: 1, short: '15분만 보고 나와요',
      routes: [train('tennoji', 'dobutsu', '덴노지 → 도부쓰엔마에'), walk('dobutsu', 'donki', '도부쓰엔마에역 → 메가돈키호테')] },
    { id: 'd2-shinsekai', day: 2, time: '15:55~17:45', start: '15:55', end: '17:45', title: '믹스주스와 쓰텐카쿠 미끄럼틀', mapUrl: map('tsuten'),
      look: ['해가 지면 탑에 무슨 색 불이 켜지는지 봐요', 'shinsekai'],
      short: '미끄럼틀은 빼고 탑 아래에서 사진만 찍어요',
      unbooked: { title: '믹스주스와 쓰텐카쿠 전망대', note: '센나리야에서 20분 쉬고 16:30에 전망대로 올라가요. 17:27 해넘이를 위에서 보고 17:40에 내려와요. 어른 1,500엔, 5~14세 800엔이에요. 저녁에는 매진될 수 있으니 맑으면 전날 밤에 사 둬요. 산 표는 환불이 안 돼요. 비가 오면 사지 말고 지하 1층 과자 가게만 본 다음, 17:00쯤 바로 저녁을 먹으러 가요. 잔잔은 낮부터 열어요.', folds: true },
      without: ['d2-donki', [train(null, 'sennariya', '지금 있는 곳 → 센나리야 커피'), walk('sennariya', 'tsuten', '센나리야 커피 → 쓰텐카쿠')]],
      routes: [walk('donki', 'sennariya', '메가돈키호테 → 센나리야 커피'), walk('sennariya', 'tsuten', '센나리야 커피 → 쓰텐카쿠')] },
    { id: 'd2-nabeya', day: 2, time: '18:00', start: '18:00', title: '나베야 저녁', mapUrl: map('nabeya'),
      leave: ['17:45', '나베야로 가는 택시를 타요'],
      unbooked: { title: '구시카쓰 잔잔에서 저녁', leave: ['17:45', '구시카쓰 잔잔으로 걸어가요'], note: '쓰텐카쿠에서 1분이에요. 나베야 앞에서 돌아서는 길이면 택시로 5분쯤이에요. 예약 없이 가고 월요일은 주문을 22:00까지 받아요. 아이 꼬치는 치즈(176엔)와 메추리알(143엔)이 무난해요.', mapUrl: map('janjan'), routes: [walk(null, 'janjan', '지금 있는 곳 → 구시카쓰 잔잔')] },
      routes: [taxi('tsuten', 'nabeya', '쓰텐카쿠 → 나베야'), walk('tsuten', 'nabeya', '쓰텐카쿠 → 나베야')] },
    { id: 'd2-return', day: 2, time: '저녁 후', start: '19:00', title: '하기노차야역에서 난바 복귀', mapUrl: map('hagi'),
      unbooked: { title: '신이마미야역에서 난바 복귀', note: '잔잔에서 신이마미야역까지 걸어가 난카이를 타면 난카이 난바역까지 갈아타지 않아요. 아이가 졸리면 택시를 타요.', mapUrl: map('shinima'), routes: [walk('janjan', 'shinima', '구시카쓰 잔잔 → 신이마미야역'), train('shinima', 'namba', '신이마미야 → 난카이 난바')] },
      routes: [walk('nabeya', 'hagi', '나베야 → 하기노차야역'), train('hagi', 'namba', '하기노차야 → 난카이 난바')] },

    { id: 'd3-depart', day: 3, time: '08:00~09:00', start: '08:00', end: '09:00', title: 'USJ 게이트로 이동', mapUrl: map('usj'),
      look: ['들어가면 스누피 개집 코스터부터 예약해요'],
      short: '08:21이나 08:24 열차를 타요. 그다음 08:39는 09:01에 닿으니 원더랜드는 하나만 타요',
      routes: [walk('namba', 'onamba', '숙소 → 오사카난바역'), train('onamba', 'ucity', '오사카난바 → 유니버설시티'), walk('ucity', 'usj', '유니버설시티역 → USJ 게이트')] },
    { id: 'd3-wonderland', day: 3, time: '입장~11:00', start: '09:00', end: '11:00', title: '원더랜드', mapUrl: map('wonder'),
      look: ['앱에서 스누피 개집 코스터부터 예약해요', null, '10:00'],
      drop: 1, short: '하나만 타고 바로 점심으로 가요',
      rain: { title: '원더랜드 실내 스누피 스튜디오', note: '비를 피해 실내 놀이 구역에서 놀아요. 바깥 놀이기구는 비가 그치면 봐요.', mapUrl: map('wonder'), folds: true, look: undefined } },
    { id: 'd3-lunch', day: 3, time: '11:00~12:30', start: '11:00', end: '12:30', title: '이른 점심과 휴식', mapUrl: map('snoopy') },
    { id: 'd3-potter', day: 3, time: '12:30~15:00', start: '12:30', end: '15:00', title: '미니언 또는 코난, 포비든 저니', mapUrl: map('potter'),
      look: ['호그스미드 입구에서 급행열차를 찾아요', 'hogsmeade'],
      short: '기념품 가게를 먼저, 그다음 미니언·코난을 빼요',
      rain: { title: '조지 공연과 포비든 저니', note: '할리우드 구역의 실내 공연 플레잉 위드 원숭이 조지를 20분쯤 앉아서 봐요. 시각과 위치는 그날 앱에서 봐요. 패스에 든 놀이기구는 그대로 타요.', mapUrl: map('potter'), folds: true } },
    { id: 'd3-nintendo-gate', day: 3, time: '15:40', start: '15:40', title: '닌텐도 월드 입구 도착', mapUrl: map('nintendo'),
      look: ['길바닥에서 여섯 자리 숫자를 찾아요', 'nintendo'],
      leave: ['15:20', '닌텐도 월드로 걸어요'] },
    { id: 'd3-mariokart', day: 3, time: '16:00~16:30', start: '16:00', end: '16:30', title: '닌텐도 월드 입장, 마리오카트', mapUrl: map('kart'),
      look: ['줄에서 커다란 쿠파 석상과 트로피를 찾아요', 'nintendo'],
      leave: ['16:25', '마리오카트 입구에 서 있어야 해요'] },
    { id: 'd3-yoshi', day: 3, time: '16:30~17:00', start: '16:30', end: '17:00', title: '요시 어드벤처', mapUrl: map('yoshi'),
      look: ['색깔 알 세 개를 찾아 단추를 눌러요', 'nintendo'],
      leave: ['16:55', '요시 입구에 서 있어야 해요'] },
    { id: 'd3-citywalk', day: 3, time: '17:00 이후', start: '17:00', title: '닌텐도 월드 야경, 시티워크 저녁', mapUrl: map('takopa'),
      look: ['해가 지면 피치 성에 불이 켜져요', 'nintendo', '17:45'],
      leave: ['17:45', '닌텐도 월드에서 나와요'], short: '타코야키를 포장해 숙소에서 먹어요',
      routes: [walk('usj', 'takopa', 'USJ 게이트 → 시티워크'), train('ucity', 'onamba', '유니버설시티 → 오사카난바'), walk('onamba', 'namba', '오사카난바역 → 숙소')] },

    { id: 'd4-checkout', day: 4, time: '09:30~09:50', start: '09:30', end: '09:50', title: '체크아웃, 짐 맡기기', mapUrl: map('namba') },
    { id: 'd4-yasaka', day: 4, time: '09:50~10:25', start: '09:50', end: '10:25', title: '난바 야사카 신사의 사자 얼굴', mapUrl: map('yasaka'),
      look: ['사자 입안의 이빨을 세어 봐요', 'yasaka'],
      drop: 1, short: '사진만 찍고 10분 만에 나서요',
      rain: { title: '신사는 빼고 덴덴타운으로 바로', drop: undefined, note: '숙소에서 화장실을 다녀와 10:10쯤 나서요. 10:25부터 조신 슈퍼키즈랜드를 보고, 11:00에 여는 슈퍼 포테토로 가요. 이미 신사에 있으면 나니와 구청 화장실에 들렀다 가요.', mapUrl: map('joshin'), routes: [walk(null, 'joshin', '지금 있는 곳 → 조신 슈퍼키즈랜드')] },
      routes: [walk('namba', 'yasaka', '숙소 → 난바 야사카 신사')] },
    { id: 'd4-denden', day: 4, time: '10:25~11:35', start: '10:25', end: '11:35', title: '덴덴타운 가게 두 곳', mapUrl: map('joshin'),
      short: '조신 한 곳만 봐요',
      without: ['d4-yasaka', [walk(null, 'joshin', '지금 있는 곳 → 조신 슈퍼키즈랜드'), walk('joshin', 'potato', '조신 슈퍼키즈랜드 → 슈퍼 포테토')]],
      routes: [walk('yasaka', 'ward', '난바 야사카 신사 → 나니와 구청 화장실'), walk('ward', 'joshin', '나니와 구청 → 조신 슈퍼키즈랜드'), walk('joshin', 'potato', '조신 슈퍼키즈랜드 → 슈퍼 포테토')] },
    { id: 'd4-sumiyoshi', day: 4, time: '선택', title: '스미요시 타이샤', optional: true, insteadOf: ['d4-yasaka', 'd4-denden'], mapUrl: map('sumi'),
      routes: [train('namba', 'sumi', '난바 → 스미요시 타이샤'), train('sumi', 'namba', '스미요시 타이샤 → 난바')] },
    { id: 'd4-lunch', day: 4, time: '11:35~13:00', start: '11:35', end: '13:00', title: '자유헌 점심과 치즈케이크', mapUrl: map('jiyuken'),
      short: '치즈케이크는 난바파크스 가는 길에 있는 난바마루이 1층에서 미리 구운 것을 사요',
      rain: { title: '난바CITY에서 우동 점심', note: '난카이 난바역과 이어진 난바CITY 남관 1층 시로키츠네에서 먹어요. 치즈케이크는 비가 그치면 사러 가요.', mapUrl: map('shiro'), routes: [walk('potato', 'shiro', '슈퍼 포테토 → 시로키츠네')], inside: true },
      routes: [walk('potato', 'pocket', '슈퍼 포테토 → 도구야스지'), walk('pocket', 'jiyuken', '도구야스지 → 자유헌'), walk('jiyuken', 'rikuro', '자유헌 → 리쿠로 아저씨 가게')] },
    { id: 'd4-parks', day: 4, time: '13:00~14:20', start: '13:00', end: '14:20', title: '난바파크스 옥상 놀이터', mapUrl: map('parks'),
      look: ['2층에서 홈베이스를 찾고 9층에서 놀아요', 'parks'],
      drop: 2, short: '놀이터에서 10분만 놀고 나와요',
      rain: { title: '난바파크스·난바CITY 스탬프', note: '2층 안내소 옆 스탬프 자리에서 종이를 집어 실내를 돌아요. 다 찍으면 안내소에서 스티커로 바꿔요. 선착순이라 떨어질 수 있어요. 어린이 화장실은 5층이에요.', mapUrl: map('parks'), routes: [walk(null, 'parks', '지금 있는 곳 → 난바파크스')] },
      routes: [walk('rikuro', 'parks', '리쿠로 아저씨 가게 → 난바파크스')] },
    { id: 'd4-bags', day: 4, time: '14:20~15:05', start: '14:20', end: '15:05', title: '숙소에서 짐 찾아 난바역으로', mapUrl: map('namba'),
      without: ['d4-parks', [walk(null, 'namba', '지금 있는 곳 → 숙소')]],
      routes: [walk('parks', 'namba', '난바파크스 → 숙소')] },
    { id: 'd4-rapit', day: 4, time: '15:05~15:50', start: '15:05', end: '15:50', title: '15:05 라피트로 간사이공항', mapUrl: map('namba'),
      look: ['15:35쯤 린쿠타운역을 지나면 바다 다리예요', 'rapit'],
      leave: ['14:50', '난카이 난바역 승강장으로 가요'], short: '15:05를 못 탈 것 같으면 공항급행 15:08이나 15:23을 타요. 15:35 라피트보다 먼저 닿아요',
      routes: [train('namba', 'kix', '난카이 난바 → 간사이공항')] },
    { id: 'd4-flight', day: 4, time: '16:00~18:10', start: '16:00', end: '18:10', title: '면세 확인과 수속, KE726 18:10 출발', mapUrl: map('kix'),
      leave: ['17:25', '탑승구로 가요'] },
  ];

  // 여행지 화면(places.html)의 아홉 곳. 순서와 id는 그 화면과 같고, 떠나기 전 아흐레 밤에 하나씩 읽는다.
  const sights = [
    { id: 'rapit', day: 1, title: '라피트와 바다 다리' },
    { id: 'dotonbori', day: 1, title: '도톤보리와 호젠지' },
    { id: 'castle', day: 2, title: '오사카성 천수각' },
    { id: 'harukas', day: 2, title: '하루카스 300' },
    { id: 'shinsekai', day: 2, title: '신세카이와 쓰텐카쿠' },
    { id: 'hogsmeade', day: 3, title: '호그스미드' },
    { id: 'nintendo', day: 3, title: '슈퍼 닌텐도 월드' },
    { id: 'yasaka', day: 4, title: '난바 야사카 신사' },
    { id: 'parks', day: 4, title: '난바파크스' },
  ];

  // 아이가 하루에 세 개씩 찾는 것. 사진과 질문은 itinerary.html에 있고, 찾은 표시는 이 휴대폰에만 남는다.
  const finds = [
    { id: 'find-window', day: 1, title: '라피트의 둥근 창문' },
    { id: 'find-peacock', day: 1, title: '다이마루의 공작새' },
    { id: 'find-moss', day: 1, title: '이끼 옷을 입은 부처님' },
    { id: 'find-octopus', day: 2, title: '오사카성의 문어 돌' },
    { id: 'find-juice', day: 2, title: '원조 믹스주스' },
    { id: 'find-tower', day: 2, title: '쓰텐카쿠의 불빛' },
    { id: 'find-butterbeer', day: 3, title: '버터맥주 거품 수염' },
    { id: 'find-castle', day: 3, title: '불 켜진 피치 성' },
    { id: 'find-doghouse', day: 3, title: '스누피의 빨간 지붕' },
    { id: 'find-lion', day: 4, title: '사자의 이빨 24개' },
    { id: 'find-console', day: 4, title: '옛날 게임기' },
    { id: 'find-cheesecake', day: 4, title: '흔들리는 치즈케이크' },
  ];

  // 자기 전에 챙길 것. 저녁 7시부터 홈에 나온다. id가 있으면 준비 목록의 그 항목이고, 마치면 빠진다.
  // unbooked가 있으면 나베야 예약이 안 된 날에만 나온다.
  const NIGHT = '19:00';
  const nights = [
    { day: 1, id: 'harukas-ticket', text: '내일 맑으면 하루카스 표를 사요. 어른 표가 오늘은 1,980엔, 내일은 2,200엔이에요' },
    { day: 1, text: '내일 가방에 가족 여권과 100엔 동전 몇 개를 넣어요. 여권은 천수각과 면세에, 동전은 오락실에 써요' },
    { day: 1, unbooked: true, text: '내일 맑으면 쓰텐카쿠 전망대 표도 사 둬요. 해넘이 시간은 매진될 수 있고, 산 표는 환불이 안 돼요' },
    { day: 2, id: 'usj-entry', text: 'USJ 앱에 스튜디오 패스를 가족 수만큼 등록해요' },
    { day: 2, text: 'USJ 여는 시각과 쉬는 놀이기구가 바뀌었는지 봐요. 09:00보다 일찍 열면 개장 60분 전에 나서요. 배터리를 충전하고, 비 예보면 우비를 넣어요' },
    { day: 3, id: 'denden', text: '내일 갈 두 가게가 여는지 봐요' },
    { day: 3, text: '큰 가방을 거의 싸 둬요' },
  ];

  // 그 시각에 바로 열 화면. 홈의 '일본어로 보여 주기' 앞에 나온다.
  // dry는 그 일정이 비 때문에 바뀌면 숨고, wet은 바뀌어야 나온다. booked·unbooked는 나베야 예약을 따른다.
  const ORDER = (shop, label) => ({ label: `${label} 주문 보여 주기`, href: `./say.html#order-${shop}` });
  const TICKETS = { label: '티켓 열기', href: './tickets.html' };
  const NIGHTCARE = { label: '밤에 아이가 아프면', href: './say.html#night' };
  const BREAKFAST = (day) => ({ day, label: '아침 먹을 곳', href: `./itinerary.html#meals-${day}` });
  const cues = [
    { day: 1, from: '07:55', to: '08:50', label: '정리권 받기', href: 'https://airwait.jp/WCSP/storeDetail/?storeNo=AKR5096436128' },
    { day: 1, from: '10:45', to: '12:10', label: '입국할 때 QR코드 쓰는 법', href: './itinerary.html#vjw-guide' },
    { day: 1, from: '12:10', to: '12:45', label: '점심에 쓸 아이 말', href: './say.html#kid' },
    { day: 1, from: '14:30', to: '16:50', label: '포켓몬 스티커 받는 말', href: './say.html#say-sticker' },
    { day: 1, from: '17:10', to: '19:00', dry: 'd1-dotonbori', ...ORDER('imai', '이마이') },
    { day: 1, from: '19:00', to: '21:00', label: '맡긴 짐 찾는 말', href: './say.html#say-bags' },
    { day: 1, from: '21:00', to: '30:00', ...NIGHTCARE }, // 30:00은 다음 날 06:00
    { from: '06:00', to: '08:45', ...BREAKFAST(2) },
    { day: 2, from: '11:10', to: '12:45', wet: 'd2-lunch', ...ORDER('doria', '도리아') },
    { day: 2, from: '11:50', to: '13:00', dry: 'd2-lunch', ...ORDER('natura', 'NATURA') },
    { day: 2, from: '15:55', to: '16:30', ...ORDER('sennariya', '센나리야') },
    { day: 2, from: '17:15', to: '18:00', booked: true, label: '나베야 주소 보여 주기', href: './say.html#say-nabeya' },
    { day: 2, from: '18:00', to: '20:00', booked: true, ...ORDER('nabeya', '나베야') },
    { day: 2, from: '17:00', to: '20:00', unbooked: true, ...ORDER('janjan', '구시카쓰') },
    { day: 2, from: '20:00', to: '30:00', ...NIGHTCARE },
    { from: '06:00', to: '07:35', ...BREAKFAST(3) },
    { day: 3, from: '08:30', to: '10:50', ...TICKETS },
    { day: 3, from: '10:50', to: '12:20', ...ORDER('snoopy', '스누피 카페') },
    { day: 3, from: '12:20', to: '17:45', ...TICKETS },
    { day: 3, from: '17:45', to: '19:30', ...ORDER('aizuya', '아이즈야') },
    { day: 3, from: '19:30', to: '30:00', ...NIGHTCARE },
    { from: '06:00', to: '09:30', ...BREAKFAST(4) },
    { day: 4, from: '11:35', to: '12:45', dry: 'd4-lunch', ...ORDER('jiyuken', '자유헌') },
    { day: 4, from: '12:45', to: '13:30', dry: 'd4-lunch', ...ORDER('rikuro', '리쿠로') },
    { day: 4, from: '14:20', to: '15:05', label: '맡긴 짐 찾는 말', href: './say.html#say-bags' },
    { day: 4, from: '15:50', to: '16:40', label: '면세 돌려받는 순서', href: './itinerary.html#tax-refund' },
  ];

  // '나베야 예약이 안 됐어요'를 저장하는 열쇠. 체크와 같은 방식이라 가족 시트로도 맞춰진다. 바꾸지 않는다.
  const UNBOOKED = 'nabeya-unbooked';

  // 오사카의 해 지는 시각. 1월 31일부터 하루씩.
  const sunsets = ['17:26', '17:27', '17:28', '17:29'];

  // due는 화면 정렬을 위한 우리 가족의 목표일이며 공식 마감이 아니다. 순서는 checklist.html과 같다.
  // optional은 하고 싶을 때만 하는 일이라 홈에는 띄우지 않는다.
  const prep = [
    { id: 'passport', due: '2026-12-31', title: '여권 기간과 학교 일정 보기' },
    { id: 'day2-hours', due: '2026-12-31', title: '나베야 예약과 영업 확인' },
    { id: 'usj', due: '2026-12-31', title: 'USJ 티켓 시각 확인' },
    { id: 'cafe', due: '2026-12-31', title: '포켓몬 카페 좌석 확인', optional: true },
    { id: 'rapit-ticket', due: '2026-12-31', title: '1/31 라피트 특급권(12/31 10시부터)' },
    { id: 'rapit-back', due: '2027-01-03', title: '2/3 라피트 특급권(1/3 10시부터)' },
    { id: 'lucua', due: '2027-01-29', title: '루쿠아 정리권이 필요한지 확인' },
    { id: 'usj-entry', due: '2027-01-29', title: 'USJ 앱 등록과 운영 시간 확인' },
    { id: 'notices', due: '2027-01-29', title: '휴관과 콩 뿌리기 공지 보기' },
    { id: 'vjw', due: '2027-01-29', title: 'Visit Japan Web 코드 만들기' },
    { id: 'airport', due: '2027-01-30', title: '항공편과 라피트 시각 다시 보기' },
    { id: 'meds', due: '2027-01-30', title: '상비약, 보험, 겨울옷 챙기기' },
    { id: 'cash', due: '2027-01-30', title: '현금과 길 잃음 카드 챙기기' },
    { id: 'harukas-ticket', due: '2027-01-31', title: '예보 보고 하루카스 표 사기' },
    { id: 'denden', due: '2027-02-02', title: '덴덴타운 두 가게와 살 것 정하기' },
  ];

  const dayStart = (day) => FIRST_DAY + (day - 1) * DAY;
  const clock = (day, text) => {
    const [hour, minute] = text.split(':').map(Number);
    return dayStart(day) + (hour * 60 + minute) * MINUTE;
  };
  const required = items.filter((item) => !item.optional);
  for (const item of required) item.startMs = clock(item.day, item.start);
  required.forEach((item, index) => {
    const following = required[index + 1];
    if (item.leave) item.leaveMs = clock(item.day, item.leave[0]);
    if (item.end) item.endMs = clock(item.day, item.end);
    else item.endMs = following?.day === item.day ? following.startMs : dayStart(item.day + 1);
  });

  // 빼기로 한 일정(isDropped)은 그날 개수와 지금·다음에서 모두 빠진다.
  const stateAt = (now, isDone, isDropped = () => false) => {
    if (now < FIRST_DAY) return { phase: 'before' };
    if (now >= dayStart(DATES.length + 1)) return { phase: 'after' };
    const day = Math.floor((now - FIRST_DAY) / DAY) + 1;
    const resolved = (item) => isDone(item.id)
      || items.some((other) => other.insteadOf?.includes(item.id) && isDone(other.id));
    const kept = required.filter((item) => !isDropped(item.id));
    const today = kept.filter((item) => item.day === day);
    const open = today.filter((item) => !resolved(item));
    const current = open.filter((item) => item.startMs <= now && now < item.endMs).at(-1) ?? null;
    const nextToday = open.find((item) => item.startMs > now);
    const next = nextToday ?? kept.find((item) => item.day === day + 1 && !resolved(item)) ?? null;
    const leaving = open.filter((item) => item.leaveMs > now && item.leaveMs - now <= LEAVE_WINDOW);
    return {
      phase: 'during',
      day,
      current,
      next,
      nextIsTomorrow: !nextToday && next !== null,
      leave: leaving.sort((a, b) => a.leaveMs - b.leaveMs)[0] ?? null,
      missed: open.filter((item) => item.endMs <= now),
      done: today.length - open.length,
      total: today.length,
      open,
    };
  };

  // rainAt은 '비 오는 날'을 누른 시각(0이면 누르지 않음).
  // 그때 이미 끝났거나 다녀온(isPast) 일정과, 들어가서 20분이 지난 실내(inside)는 바꾸지 않는다.
  const INSIDE = 20 * MINUTE;
  const rained = (item, rainAt, isPast = () => false) => Boolean(rainAt && item.rain) && item.endMs > rainAt && !isPast(item.id)
    && !(item.rain.inside && rainAt >= item.startMs + INSIDE);

  // 비 때문에 바뀐 일정은 제목·설명·지도·경로가 rain 것이 된다. rain에 경로가 없으면 원래 경로도 보이지 않고,
  // short는 원래 일정을 줄이는 방법이라 함께 빠진다. look은 같은 곳에 그대로 있을 때(folds)만 남는다.
  // 앞 일정에 가지 않았으면 경로의 출발점을 바꾼다(without). 비가 와도 같은 곳에 있었으면 그대로다.
  const shown = (item, rainAt, isDropped = () => false, unbooked = false, isPast = () => false) => {
    if (rained(item, rainAt, isPast)) return { ...item, short: undefined, routes: undefined, look: item.rain.folds ? item.look : undefined, ...item.rain };
    const [before, routes] = item.without ?? [];
    const prior = before && items.find(({ id }) => id === before);
    const skipped = before && (isDropped(before) || (rained(prior, rainAt, isPast) && prior.rain.mapUrl !== prior.mapUrl));
    const view = skipped ? { ...item, routes } : item;
    return unbooked && item.unbooked ? { ...view, short: undefined, look: item.unbooked.folds ? item.look : undefined, ...item.unbooked } : view;
  };

  const isNight = (now) => now >= FIRST_DAY && (now - FIRST_DAY) % DAY >= clock(1, NIGHT) - FIRST_DAY;
  // 떠나기 전 아흐레 동안 하루에 한 곳씩.
  const storyAt = (now) => sights[Math.floor((now - FIRST_DAY) / DAY) + sights.length] ?? null;
  const tonight = (now, isDone, unbooked = false) => nights.filter((night) => now >= clock(night.day, NIGHT)
    && now < dayStart(night.day + 1) && !(night.id && isDone(night.id)) && (!night.unbooked || unbooked));
  const cueAt = (now, rainAt = 0, unbooked = false) => {
    const wet = (id) => rained(items.find((item) => item.id === id), rainAt);
    return cues.find((cue) => now >= clock(cue.day, cue.from) && now < clock(cue.day, cue.to)
      && !(cue.dry && wet(cue.dry)) && !(cue.wet && !wet(cue.wet)) && !(unbooked ? cue.booked : cue.unbooked)) ?? null;
  };

  // 빼면 그곳으로 가는 이동도 함께 빠지는 묶음. 하나를 되돌리면 모두 되돌린다.
  const DROP_GROUPS = [['d1-lucua', 'd1-umeda']];
  // 빼도 남는 이동(15:20 도착)을 뺀, 실제로 머무는 시간. 벌 시간을 부풀리지 않는다.
  const STAYS = { 'd2-donki': ['15:20', '15:55'] };
  const dropGroup = (id) => DROP_GROUPS.find((ids) => ids.includes(id)) ?? [id];
  const dropPlan = (item, now) => {
    const gone = required.filter((other) => other === item || (dropGroup(item.id).includes(other.id) && other.startMs > now));
    const saved = gone.map((other) => {
      const [from, to] = STAYS[other.id] ?? [other.start, other.end];
      return Math.max(0, clock(other.day, to) - Math.max(now, clock(other.day, from)));
    });
    return { ids: gone.map((other) => other.id), savedMs: saved.reduce((sum, ms) => sum + ms, 0) };
  };

  // 일본 기상청 오사카 예보에서 그날(day를 안 주면 오늘) 최고 기온과, 지금부터 그날 자정까지 비 올 확률 가운데 가장 큰 값을 찾는다.
  // 발표 시각마다 배열 순서와 길이가 달라서 날짜와 시각으로 찾는다. 없으면 null.
  const readForecast = (data, now, day = null) => {
    const dateOf = (ms) => new Date(ms + 9 * 60 * MINUTE).toISOString().slice(0, 10);
    const wanted = dateOf(day === null ? now : dayStart(day));
    const list = (value) => (Array.isArray(value) ? value : []);
    const read = (name, place) => list(data)
      .flatMap((report) => list(report?.timeSeries))
      .flatMap((series) => {
        const values = list(list(series?.areas).find((entry) => entry?.area?.name === place)?.[name]);
        return values.map((value, i) => ({ at: Date.parse(series.timeDefines?.[i]), value: value === '' || value === null ? NaN : Number(value) }));
      })
      .filter(({ at, value }) => !Number.isNaN(at) && !Number.isNaN(value) && dateOf(at) === wanted);
    // temps의 00:00은 아침 최저, 09:00은 낮 최고다. pops는 6시간 단위다.
    const noon = read('temps', '大阪').find(({ at }) => new Date(at).getUTCHours() === 0);
    // 다음 날들은 잠든 새벽(0~6시) 비를 빼고 본다. 하루에 값이 하나뿐인 주간 예보는 그 값을 쓴다.
    const slots = read('pops', '大阪府').filter(({ at }) => at + 6 * 60 * MINUTE > now);
    const awake = slots.filter(({ at }) => at < now || new Date(at).getUTCHours() !== 15);
    const rains = (awake.length ? awake : slots).map(({ value }) => value);
    return {
      max: (noon ?? read('tempsMax', '大阪')[0])?.value ?? null,
      rain: rains.length ? Math.max(...rains) : null,
    };
  };

  const pendingPrep = (isDone) => prep
    .filter((item) => !isDone(item.id))
    .sort((a, b) => a.due.localeCompare(b.due));
  // 홈에 보여 줄 준비. 오늘까지인 것은 모두 맨 위에, 나머지는 기한이 가까운 것 두 개만 둔다.
  const homePrep = (now, isDone) => {
    const today = new Date(now + 9 * 60 * MINUTE).toISOString().slice(0, 10);
    const pending = pendingPrep(isDone).filter((item) => !item.optional);
    return [...pending.filter(({ due }) => due === today), ...pending.filter(({ due }) => due !== today).slice(0, 2)];
  };

  // ?now=2027-02-01T13:40 으로 여행 중 화면을 미리 본다. 이때 체크는 저장하지 않는다(checks.js).
  const wanted = new URLSearchParams(location.search).get('now') ?? '';
  const previewStart = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(wanted) ? Date.parse(`${wanted}:00+09:00`) : NaN;
  const preview = !Number.isNaN(previewStart);
  const opened = Date.now();
  const now = () => (preview ? previewStart + (Date.now() - opened) : Date.now());

  window.OsakaTrip = {
    items, sights, finds, nights, cues, sunsets, unbookedId: UNBOOKED, prep, dates: DATES, firstDay: FIRST_DAY, dayMs: DAY,
    clock, stateAt, rained, shown, isNight, storyAt, tonight, cueAt, dropGroup, dropPlan, readForecast, pendingPrep, homePrep, preview, now,
  };
})();
