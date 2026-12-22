const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const parents = p => Array.isArray(p?.parentIds) ? p.parentIds : p?.parentId ? [p.parentId] : [];
const find = (people, name) => {
  const q = name.toLocaleLowerCase('vi').trim();
  return people.find(p => p.name.toLocaleLowerCase('vi') === q) ||
    people.find(p => p.name.toLocaleLowerCase('vi').includes(q) && q.length >= 3);
};
const names = arr => arr.length ? arr.map(p => p.name).join(', ') : 'Chưa có thông tin trong gia phả.';
function answer(q, people) {
  const s = q.toLocaleLowerCase('vi').trim();
  if (!s) return 'Đại ca hãy nhập câu hỏi. Ví dụ: “Cha mẹ của Nguyễn Văn A là ai?”';
  if (/kiểm tra|rà soát|lỗi dữ liệu|dữ liệu sai/.test(s)) {
    const issues = [];
    const seen = new Map();
    people.forEach(p => { const k = p.name.toLocaleLowerCase('vi').trim(); if (seen.has(k)) issues.push('Trùng tên: ' + p.name); else seen.set(k, p.id); });
    people.forEach(p => {
      const b = Number(p.birth), d = Number(p.death);
      if (p.birth && (!Number.isInteger(b) || b < 1000 || b > new Date().getFullYear())) issues.push('Năm sinh chưa hợp lý: ' + p.name);
      if (p.death && (!Number.isInteger(d) || d < 1000 || d > new Date().getFullYear())) issues.push('Năm mất chưa hợp lý: ' + p.name);
      if (p.birth && p.death && d < b) issues.push('Năm mất trước năm sinh: ' + p.name);
      if (parents(p).includes(p.id)) issues.push('Tự nhận mình là cha/mẹ: ' + p.name);
      parents(p).forEach(id => { if (!people.some(x => x.id === id)) issues.push('Thiếu hồ sơ cha/mẹ của: ' + p.name); });
      if (p.spouseId && !people.some(x => x.id === p.spouseId)) issues.push('Không tìm thấy hồ sơ vợ/chồng của: ' + p.name);
    });
    return issues.length ? 'Tìm thấy ' + issues.length + ' điểm cần kiểm tra:\n• ' + [...new Set(issues)].join('\n• ') : 'Đã kiểm tra ' + people.length + ' hồ sơ. Chưa phát hiện lỗi cơ bản về năm sinh, năm mất, tên trùng hoặc liên kết quan hệ.';
  }
  if (/bao nhiêu|tổng số|có mấy người/.test(s)) return 'Gia phả hiện có ' + people.length + ' thành viên chính thức; ' + people.filter(p => p.status !== 'deceased').length + ' người còn sống và ' + people.filter(p => p.status === 'deceased').length + ' người đã mất.';
  if (/ai (là )?(lớn tuổi nhất|già nhất|cao tuổi nhất)|người (lớn tuổi nhất|già nhất|cao tuổi nhất)|sinh (sớm nhất|đầu tiên)/.test(s) || /ai lớn nhất/.test(s)) {
    const known = people.map(p => ({p, year: Number(p.birth)})).filter(x => Number.isInteger(x.year) && x.year > 0 && x.year < 3000);
    if (!known.length) return 'Chưa thể xác định ai lớn tuổi nhất vì gia phả chưa có năm sinh hợp lệ. Đại ca hãy bổ sung năm sinh trong hồ sơ thành viên.';
    const earliest = Math.min(...known.map(x => x.year));
    const oldest = known.filter(x => x.year === earliest).map(x => x.p);
    return 'Theo năm sinh đã nhập, người lớn tuổi nhất là: ' + names(oldest) + '. Năm sinh: ' + earliest + '. Tôi chỉ kết luận theo dữ liệu hiện có; nếu còn người chưa ghi năm sinh thì kết quả có thể chưa đầy đủ.';
  }
  if (/ai (nhỏ tuổi nhất|trẻ nhất)|người (nhỏ tuổi nhất|trẻ nhất)|sinh muộn nhất/.test(s)) {
    const known = people.map(p => ({p, year: Number(p.birth)})).filter(x => Number.isInteger(x.year) && x.year > 0 && x.year < 3000);
    if (!known.length) return 'Chưa thể xác định người nhỏ tuổi nhất vì chưa có năm sinh hợp lệ.';
    const latest = Math.max(...known.map(x => x.year));
    return 'Theo năm sinh đã nhập, người nhỏ tuổi nhất là: ' + names(known.filter(x => x.year === latest).map(x => x.p)) + '. Năm sinh: ' + latest + '.';
  }
  if (/ai chưa có cha mẹ|thiếu cha mẹ/.test(s)) {
    const a = people.filter(p => !parents(p).length);
    return 'Có ' + a.length + ' hồ sơ chưa khai báo cha/mẹ: ' + names(a) + '\nLưu ý: người ở thế hệ gốc có thể không cần khai báo cha mẹ.';
  }
  const person = people.slice().sort((a,b) => b.name.length-a.name.length).find(p => s.includes(p.name.toLocaleLowerCase('vi')));
  if (!person) return 'Tôi chưa tìm thấy tên thành viên trong câu hỏi. Hãy nhập đúng họ tên đang có trong gia phả, hoặc mở mục Thành viên để kiểm tra tên.';
  const ps = parents(person).map(id => people.find(x => x.id === id)).filter(Boolean);
  const spouse = people.find(x => x.id === person.spouseId) || people.find(x => x.spouseId === person.id);
  const kids = people.filter(x => parents(x).includes(person.id));
  if (/ông nội|bà nội|ông ngoại|bà ngoại|ông bà/.test(s)) {
    const grandparents = ps.flatMap(p => parents(p).map(id => people.find(x => x.id === id)).filter(Boolean));
    return grandparents.length ? 'Ông/bà của ' + person.name + ' theo dữ liệu hiện có: ' + names(grandparents) + '. Gia phả chưa ghi rõ bên nội hay bên ngoại nếu chưa phân biệt quan hệ cha/mẹ.' : 'Chưa đủ dữ liệu cha/mẹ và ông/bà của ' + person.name + '.';
  }
  if (/cha mẹ|bố mẹ|ba mẹ|cha của|mẹ của/.test(s)) return 'Cha/mẹ của ' + person.name + ': ' + names(ps) + (ps.length < 2 ? '\nCó thể bổ sung quan hệ còn thiếu trong hồ sơ thành viên.' : '');
  if (/vợ|chồng|phối ngẫu/.test(s)) return 'Vợ/chồng của ' + person.name + ': ' + (spouse?.name || 'Chưa khai báo.');
  if (/con cái|các con|con của|con trai|con gái/.test(s)) return 'Con của ' + person.name + ': ' + names(kids) + (kids.length ? '\nTổng cộng: ' + kids.length + ' người.' : '');
  if (/anh chị em|anh em|chị em|sibling/.test(s)) {
    const sibs = people.filter(x => x.id !== person.id && parents(x).some(id => parents(person).includes(id)) && parents(person).length);
    return 'Anh/chị/em có chung ít nhất một cha/mẹ với ' + person.name + ': ' + names(sibs);
  }
  if (/thông tin|hồ sơ|tiểu sử|năm sinh/.test(s)) return 'Thông tin ' + person.name + ':\n- Danh xưng: ' + (person.title || 'Chưa ghi') + '\n- Năm sinh: ' + (person.birth || 'Chưa ghi') + '\n- Năm mất: ' + (person.death || 'Chưa ghi') + '\n- Quê quán: ' + (person.hometown || 'Chưa ghi') + '\n- Cha/mẹ: ' + names(ps) + '\n- Vợ/chồng: ' + (spouse?.name || 'Chưa ghi') + '\n- Con: ' + names(kids);
  return 'Tôi tìm thấy ' + person.name + '. Đại ca có thể hỏi về cha mẹ, ông bà, vợ/chồng, con cái, anh chị em hoặc thông tin hồ sơ của người này.';
}
export function renderAssistant(host, people) {
  host.innerHTML = '<section class="panel"><span class="eyebrow">TRỢ LÝ GIA PHẢ · MIỄN PHÍ</span><h2>Hỏi đáp về dòng họ</h2><p class="muted">Trợ lý xử lý ngay trên thiết bị, không gửi dữ liệu gia đình ra dịch vụ AI bên ngoài và không cần API key. Có thể tra cứu quan hệ và kiểm tra lỗi cơ bản.</p><div class="assistant-examples"><button type="button" class="secondary" data-q="Cha mẹ của ">Cha mẹ của ai?</button><button type="button" class="secondary" data-q="Vợ chồng của ">Vợ/chồng</button><button type="button" class="secondary" data-q="Con của ">Con cái</button><button type="button" class="secondary" data-q="Kiểm tra dữ liệu gia phả">Kiểm tra dữ liệu</button><button type="button" class="secondary" data-q="Gia phả có bao nhiêu người?">Thống kê</button></div><form id="assistant-form" class="assistant-form"><textarea id="assistant-question" rows="3" placeholder="Ví dụ: Cha mẹ của Nguyễn Văn A là ai?"></textarea><button class="gold" type="submit">Hỏi trợ lý</button></form><div id="assistant-answer" class="assistant-answer">Câu trả lời sẽ hiện ở đây.</div><p class="muted">Lưu ý: Đây là trợ lý tra cứu theo quy tắc, chưa phải mô hình AI hội thoại tự do. Nếu dữ liệu quan hệ chưa được nhập, trợ lý sẽ báo chưa đủ thông tin thay vì tự đoán.</p></section>';
  const input = host.querySelector('#assistant-question');
  host.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { input.value = b.dataset.q; input.focus(); });
  host.querySelector('#assistant-form').onsubmit = e => {
    e.preventDefault();
    host.querySelector('#assistant-answer').textContent = answer(input.value, people);
  };
}
