// 가족 체크 공유가 휴대폰에서 되는지 확인하는 시험용 스크립트.
// 스프레드시트나 드라이브를 건드리지 않고, 짧은 시험 값 하나만 스크립트 속성에 저장한다.

// 처음 한 번 실행한다. 실행 로그에 나온 암호를 시험 페이지에 넣는다.
function setup() {
  const key = Utilities.getUuid() + Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty('FAMILY_KEY', key);
  console.log('시험용 암호: ' + key);
}

function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty('FAMILY_KEY');
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (error) {
    return reply({ ok: false, error: 'bad-request' });
  }
  if (!saved || !body || body.key !== saved) return reply({ ok: false, error: 'bad-key' });
  if (body.value !== undefined) {
    if (!/^[a-z0-9]{1,20}$/.test(body.value)) return reply({ ok: false, error: 'bad-value' });
    props.setProperty('TRIAL_VALUE', body.value);
  }
  return reply({ ok: true, value: props.getProperty('TRIAL_VALUE') });
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
