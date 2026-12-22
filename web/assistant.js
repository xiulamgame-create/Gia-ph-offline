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
  if (!s) return 'Đại ca hãy nhập câu hỏi về một người hoặc quan hệ trong gia phả.';
  const byId = id => people.find(p => p.id === id);
  const parentsOf = p => parents(p).map(byId).filter(Boolean);
  const childrenOf = p => people.filter(x => parents(x).includes(p.id));
  const siblingsOf = p => people.filter(x => x.id !== p.id && parents(x).some(id => parents(p).some(y => y.id === id)) && parents(p).length);
  const partnerOf = p => people.find(x => x.id === p.spouseId) || people.find(x => x.spouseId === p.id);
  const person = people.slice().sort((a,b) => b.name.length-a.name.length).find(p => s.includes(p.name.toLocaleLowerCase('vi')));
  const roots = people.filter(p => !parents(p).length);
  const count = arr => [...new Map(arr.map(x => [x.id,x])).values()];
  const namesLocal = arr => names(count(arr));
  const ancestorPaths = (p, seen = new Set()) => {
    if (!p || seen.has(p.id)) return [];
    const next = new Set(seen); next.add(p.id);
    return parentsOf(p).flatMap(a => [a, ...ancestorPaths(a, next)]);
  };
  const isAncestor = (a, b) => ancestorPaths(b).some(x => x.id === a.id);
  const siblings = p => siblingsOf(p);
  const unclesAunts = p => count(parentsOf(p).flatMap(parent => siblings(parent)));
  const cousins = p => count(unclesAunts(p).flatMap(relative => childrenOf(relative)).filter(x => x.id !== p.id));
  if (/kiểm tra|rà soát|lỗi dữ liệu|dữ liệu sai/.test(s)) {
    const issues = [];
    const seen = new Set();
    people.forEach(p => {
      const k = p.name.toLocaleLowerCase('vi').trim();
      if (seen.has(k)) issues.push('Trùng tên: ' + p.name); seen.add(k);
      const b = Number(p.birth), d = Number(p.death);
      if (p.birth && (!Number.isInteger(b) || b < 1000 || b > new Date().getFullYear())) issues.push('Năm sinh chưa hợp lý: ' + p.name);
      if (p.death && (!Number.isInteger(d) || d < 1000 || d > new Date().getFullYear())) issues.push('Năm mất chưa hợp lý: ' + p.name);
      if (p.birth && p.death && d < b) issues.push('Năm mất trước năm sinh: ' + p.name);
      if (parents(p).includes(p.id)) issues.push('Tự nhận mình là cha/mẹ: ' + p.name);
      parents(p).forEach(id => { if (!byId(id)) issues.push('Thiếu hồ sơ cha/mẹ của: ' + p.name); });
      if (p.spouseId && !byId(p.spouseId)) issues.push('Không tìm thấy hồ sơ vợ/chồng của: ' + p.name);
    });
    return issues.length ? 'Có ' + issues.length + ' điểm cần kiểm tra:\n• ' + [...new Set(issues)].join('\n• ') : 'Đã kiểm tra ' + people.length + ' hồ sơ, chưa phát hiện lỗi cơ bản.';
  }
  if (/bao nhiêu|tổng số|có mấy người/.test(s)) return 'Gia phả có ' + people.length + ' thành viên; ' + people.filter(p => p.status !== 'deceased').length + ' người còn sống và ' + people.filter(p => p.status === 'deceased').length + ' người đã mất.';
  if (/ai lớn nhất|vai vế cao nhất|người đứng đầu|thủy tổ|tổ tiên đầu tiên|đời đầu tiên/.test(s)) {
    return roots.length ? 'Theo quan hệ đã khai báo, những người ở tầng gốc cao nhất của cây gia phả là: ' + namesLocal(roots) + '. Đây là người chưa có cha/mẹ được khai báo trong cây, chưa thể khẳng định ai là thủy tổ nếu dữ liệu tổ tiên còn thiếu.' : 'Chưa xác định được tầng gốc của gia phả.';
  }
  if (/ai lớn tuổi nhất|già nhất|cao tuổi nhất/.test(s)) {
    const known = people.filter(p => Number.isInteger(Number(p.birth)) && Number(p.birth) > 0);
    if (!known.length) return 'Chưa có năm sinh để xác định người lớn tuổi nhất.';
    const y = Math.min(...known.map(p => Number(p.birth)));
    return 'Theo năm sinh đã nhập, người lớn tuổi nhất là ' + namesLocal(known.filter(p => Number(p.birth) === y)) + ' (sinh năm ' + y + '). Đây là tuổi thực tế, không phải vai vế trong họ.';
  }
  if (/ai nhỏ tuổi nhất|trẻ nhất/.test(s)) {
    const known = people.filter(p => Number.isInteger(Number(p.birth)) && Number(p.birth) > 0);
    if (!known.length) return 'Chưa có năm sinh để xác định người nhỏ tuổi nhất.';
    const y = Math.max(...known.map(p => Number(p.birth)));
    return 'Theo năm sinh đã nhập, người nhỏ tuổi nhất là ' + namesLocal(known.filter(p => Number(p.birth) === y)) + ' (sinh năm ' + y + ').';
  }
  if (/ai chưa có cha mẹ|thiếu cha mẹ/.test(s)) return 'Có ' + roots.length + ' người chưa khai báo cha/mẹ: ' + namesLocal(roots) + '. Đây có thể là các hồ sơ ở gốc cây hoặc dữ liệu còn thiếu.';
  if (!person) return 'Tôi chưa xác định được thành viên. Đại ca hãy nhập đúng họ tên đang có trong danh sách gia phả để tôi lần theo các nhánh quan hệ.';
  const ps = parentsOf(person), kids = childrenOf(person), sibs = siblings(person), spouse = partnerOf(person);
  if (/chú bác|bác chú|cô dì|chú|bác|cô|dì/.test(s) && /(của|là ai)/.test(s)) {
    const rel = unclesAunts(person);
    const father = ps.find(x => x.gender === 'Nam');
    const mother = ps.find(x => x.gender === 'Nữ');
    const paternal = father ? siblings(father) : [];
    const maternal = mother ? siblings(mother) : [];
    return 'Xét theo anh chị em ruột của cha/mẹ:\n- Bên nội (anh chị em của cha): ' + namesLocal(paternal) + '\n- Bên ngoại (anh chị em của mẹ): ' + namesLocal(maternal) + '\nTổng cộng tìm thấy ' + rel.length + ' người thuộc thế hệ chú/bác/cô/dì. Nếu chưa khai báo giới tính hoặc cha/mẹ thì chưa phân biệt chính xác cách gọi.';
  }
  if (/anh chị em|anh em|chị em/.test(s)) return 'Anh/chị/em của ' + person.name + ' (có chung ít nhất một cha/mẹ): ' + namesLocal(sibs) + '.';
  if (/anh em họ|chị em họ|anh chị em họ|anh em con chú|anh em con bác|anh em con cô|anh em con dì/.test(s)) return 'Anh/chị/em họ của ' + person.name + ' (con của anh chị em cha/mẹ): ' + namesLocal(cousins(person)) + '.';
  if (/ông nội|bà nội|ông ngoại|bà ngoại|ông bà/.test(s)) {
    const father = ps.find(x => x.gender === 'Nam'), mother = ps.find(x => x.gender === 'Nữ');
    const paternal = father ? parentsOf(father) : [];
    const maternal = mother ? parentsOf(mother) : [];
    if (/nội/.test(s)) return 'Ông bà nội của ' + person.name + ': ' + namesLocal(paternal) + '.';
    if (/ngoại/.test(s)) return 'Ông bà ngoại của ' + person.name + ': ' + namesLocal(maternal) + '.';
    return 'Ông bà của ' + person.name + ': ' + namesLocal([...paternal, ...maternal]) + '.';
  }
  if (/cha mẹ|bố mẹ|ba mẹ|cha của|mẹ của/.test(s)) return 'Cha/mẹ của ' + person.name + ': ' + namesLocal(ps) + '.';
  if (/vợ|chồng|phối ngẫu/.test(s)) return 'Vợ/chồng của ' + person.name + ': ' + (spouse?.name || 'Chưa khai báo quan hệ vợ/chồng.') + '.';
  if (/con cái|các con|con của|con trai|con gái/.test(s)) return 'Con của ' + person.name + ': ' + namesLocal(kids) + '.';
  if (/cháu/.test(s)) return 'Cháu (con của các con) của ' + person.name + ': ' + namesLocal(kids.flatMap(x => childrenOf(x))) + '.';
  if (/thông tin|hồ sơ|tiểu sử|năm sinh/.test(s)) return 'Thông tin ' + person.name + ':\n- Danh xưng: ' + (person.title || 'Chưa ghi') + '\n- Năm sinh: ' + (person.birth || 'Chưa ghi') + '\n- Cha/mẹ: ' + namesLocal(ps) + '\n- Vợ/chồng: ' + (spouse?.name || 'Chưa ghi') + '\n- Anh/chị/em: ' + namesLocal(sibs) + '\n- Con: ' + namesLocal(kids) + '\n- Chú/bác/cô/dì: ' + namesLocal(unclesAunts(person)) + '\n- Anh/chị/em họ: ' + namesLocal(cousins(person));
  return 'Tôi đã tìm thấy ' + person.name + '. Có thể tra cứu cha mẹ, ông bà nội/ngoại, anh chị em ruột, chú bác cô dì, anh chị em họ, vợ chồng, con và cháu dựa trên các liên kết trong gia phả.';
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
