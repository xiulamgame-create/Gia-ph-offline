import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY, FAMILY_NAME, FAMILY_ID } from './config.js';
import { renderAssistant } from './assistant.js';

const $ = (s, root = document) => root.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const app = $('#app');
const configured = SUPABASE_URL && SUPABASE_ANON_KEY && !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.includes('YOUR_');
let db, user, family, role = 'contributor', people = [], memberRows = [], proposals = [], accessList = [], auditRows = [], tab = 'tree';

function toast(message) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = message; document.body.append(el);
  setTimeout(() => el.remove(), 3600);
}
function isOwner() { return role === 'owner'; }
function canSuggest() { return role === 'contributor'; }
function parentIds(p) {
  if (Array.isArray(p?.parentIds)) return [...new Set(p.parentIds.filter(Boolean))];
  return p?.parentId ? [p.parentId] : [];
}
function partnerOf(p) {
  if (!p) return null;
  const explicit = people.find(x => x.id === p.spouseId && x.id !== p.id && (!x.spouseId || x.spouseId === p.id));
  if (explicit) return explicit;
  if (!p.spouseId) {
    const reverse = people.find(x => x.id !== p.id && x.spouseId === p.id);
    if (reverse) return reverse;
  }
  const child = people.find(k => parentIds(k).includes(p.id) && parentIds(k).length > 1);
  if (child) {
    const otherParentId = parentIds(child).find(id => id !== p.id);
    return people.find(x => x.id === otherParentId) || null;
  }
  return null;
}
function childrenOf(ids) {
  return people.filter(x => parentIds(x).some(id => ids.includes(id)));
}
function card(p) {
  const photo = p.photo ? '<img class="avatar" src="' + esc(p.photo) + '" alt="Ảnh ' + esc(p.name) + '">' : '<span class="avatar avatar-empty">✦</span>';
  return '<button type="button" class="person ' + (p.status === 'deceased' ? 'dead' : '') + '" data-person="' + esc(p.id) + '">' +
    photo + '<span class="person-copy"><strong>' + (p.title ? '<i class="tag">' + esc(p.title) + '</i><br>' : '') + esc(p.name) +
    '</strong><small>' + (p.birth ? 'Sinh ' + esc(p.birth) + ' · ' : '') + (p.status === 'deceased' ? 'Đã mất' : 'Còn sống') + '</small></span></button>';
}
function node(p, seen) {
  if (!p || seen.has(p.id)) return '';
  seen.add(p.id);
  const mate = partnerOf(p);
  if (mate && !seen.has(mate.id)) seen.add(mate.id);
  const coupleIds = [p.id, mate?.id].filter(Boolean);
  const kids = childrenOf(coupleIds).filter(x => !seen.has(x.id));
  return '<div class="unit"><div class="couple">' + card(p) + (mate ? card(mate) : '') + '</div>' +
    (kids.length ? '<div class="kids">' + kids.map(x => node(x, seen)).join('') + '</div>' : '') + '</div>';
}
function renderTree() {
  const roots = people.filter(p => !parentIds(p).length);
  const seen = new Set();
  const main = roots.map(p => node(p, seen)).join('');
  const orphans = people.filter(p => !seen.has(p.id)).map(p => node(p, seen)).join('');
  return main || orphans ? '<div class="tree-roots">' + main + orphans + '</div>' :
    '<div class="empty">Chưa có thành viên. Hãy thêm người đầu tiên.</div>';
}
async function logAction(action, detail = {}) {
  try {
    const { error } = await db.from('family_audit').insert({
      family_id: family.id, actor_id: user.id, action, detail
    });
    if (error) console.warn('Không ghi được nhật ký:', error.message);
  } catch (e) { console.warn('Không ghi được nhật ký:', e); }
}
async function load() {
  const { data: f, error: fe } = await db.from('family_settings').select('*').eq('id', FAMILY_ID).maybeSingle();
  if (fe) throw fe;
  if (!f) throw new Error('Không tìm thấy hồ sơ gia đình đã cấu hình.');
  family = f;
  const { data: a, error: ae } = await db.from('family_access').select('role').eq('family_id', f.id).eq('user_id', user.id).maybeSingle();
  if (ae) throw ae;
  role = f.owner_id === user.id ? 'owner' : (a?.role || '');
  if (!role) throw new Error('Tài khoản chưa được chủ gia đình cấp quyền.');
  const results = await Promise.all([
    db.from('family_members').select('*').eq('family_id', f.id).order('created_at', { ascending: true }),
    db.from('family_proposals').select('*').eq('family_id', f.id).order('created_at', { ascending: false })
  ]);
  if (results[0].error) throw results[0].error;
  if (results[1].error) throw results[1].error;
  memberRows = results[0].data || [];
  people = memberRows.map(row => ({ ...(row.person || {}), id: row.id }));
  proposals = results[1].data || [];
  accessList = []; auditRows = [];
  if (isOwner()) {
    const [accessResult, auditResult] = await Promise.all([
      db.from('family_access').select('user_id,role,created_at').eq('family_id', f.id).order('created_at', { ascending: true }),
      db.from('family_audit').select('*').eq('family_id', f.id).order('created_at', { ascending: false }).limit(100)
    ]);
    if (accessResult.error) throw accessResult.error;
    if (auditResult.error) throw auditResult.error;
    accessList = accessResult.data || [];
    auditRows = auditResult.data || [];
  }
}
function field(label, name, value = '', type = 'text') {
  return '<label class="field">' + label + '<input name="' + name + '" type="' + type + '" value="' + esc(value) + '"></label>';
}
function isDescendant(ancestorId, candidateId, visited = new Set()) {
  if (!ancestorId || !candidateId || visited.has(ancestorId)) return false;
  visited.add(ancestorId);
  const children = people.filter(x => parentIds(x).includes(ancestorId));
  if (children.some(x => x.id === candidateId)) return true;
  return children.some(x => isDescendant(x.id, candidateId, visited));
}
function parentSelect(label, name, selected, excludeId) {
  return '<label class="field">' + label + '<select name="' + name + '"><option value="">Chưa chọn</option>' +
    people.filter(x => x.id !== excludeId && (!excludeId || !isDescendant(excludeId, x.id))).map(x => '<option value="' + esc(x.id) + '" ' + (selected === x.id ? 'selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>';
}
function personForm(p, editing) {
  p = p || {};
  const ids = parentIds(p);
  const editable = isOwner() || canSuggest();
  return '<form id="person-form" class="grid">' +
    field('Họ và tên *', 'name', p.name || '') +
    field('Danh xưng / vai vế', 'title', p.title || '') +
    '<label class="field">Giới tính<select name="gender"><option value="">Chưa rõ</option><option value="Nam" ' + (p.gender === 'Nam' ? 'selected' : '') + '>Nam</option><option value="Nữ" ' + (p.gender === 'Nữ' ? 'selected' : '') + '>Nữ</option><option value="Khác" ' + (p.gender === 'Khác' ? 'selected' : '') + '>Khác</option></select></label>' +
    field('Năm sinh', 'birth', p.birth || '', 'number') +
    field('Năm mất', 'death', p.death || '', 'number') +
    '<label class="field">Tình trạng<select name="status"><option value="alive" ' + (p.status !== 'deceased' ? 'selected' : '') + '>Còn sống</option><option value="deceased" ' + (p.status === 'deceased' ? 'selected' : '') + '>Đã mất</option></select></label>' +
    field('Quê quán', 'hometown', p.hometown || '') +
    '<label class="field full">Ghi chú<textarea name="note" rows="3">' + esc(p.note || '') + '</textarea></label>' +
    '<label class="field full">Ảnh chân dung<input name="photo" type="file" accept="image/*"><small class="muted">Ảnh sẽ tự thu nhỏ để tải nhanh hơn.</small></label>' +
    '<div class="relation-fields field full"><h3>Quan hệ gia đình</h3><div class="grid">' +
      parentSelect('Cha / mẹ thứ nhất', 'parent1', ids[0] || '', p.id) +
      parentSelect('Cha / mẹ thứ hai', 'parent2', ids[1] || '', p.id) +
      parentSelect('Vợ / chồng', 'spouseId', p.spouseId || '', p.id) +
    '</div><p class="muted">Chọn cả cha và mẹ để hệ thống tự ghép hai người thành một cặp trong sơ đồ, kể cả khi chưa khai báo quan hệ vợ chồng.</p></div>' +
    '<div class="actions field full"><button class="gold" type="submit">' + (isOwner() ? 'Lưu hồ sơ' : 'Gửi chủ gia đình duyệt') + '</button>' +
      (editing ? '<button type="button" class="danger" id="request-delete">' + (isOwner() ? 'Xóa hồ sơ' : 'Đề xuất xóa') + '</button>' : '') +
      '<button type="button" class="secondary" id="cancel-edit">Đóng</button></div></form>';
}
function detailHtml(p) {
  const parents = parentIds(p).map(id => people.find(x => x.id === id)?.name).filter(Boolean);
  const mate = partnerOf(p);
  const kids = childrenOf([p.id]).map(x => x.name);
  return '<div class="detail-grid">' +
    (p.title ? '<div><small>Danh xưng</small><b>' + esc(p.title) + '</b></div>' : '') +
    (p.gender ? '<div><small>Giới tính</small><b>' + esc(p.gender) + '</b></div>' : '') +
    (p.birth ? '<div><small>Năm sinh</small><b>' + esc(p.birth) + '</b></div>' : '') +
    (p.death ? '<div><small>Năm mất</small><b>' + esc(p.death) + '</b></div>' : '') +
    '<div><small>Tình trạng</small><b class="' + (p.status === 'deceased' ? 'state-dead' : 'state-alive') + '">' + (p.status === 'deceased' ? 'Đã mất' : 'Còn sống') + '</b></div>' +
    (p.hometown ? '<div class="wide"><small>Quê quán</small><b>' + esc(p.hometown) + '</b></div>' : '') +
    (parents.length ? '<div class="wide"><small>Cha / mẹ</small><b>' + parents.map(esc).join(' · ') + '</b></div>' : '') +
    (mate ? '<div class="wide"><small>Vợ / chồng</small><b>' + esc(mate.name) + '</b></div>' : '') +
    (kids.length ? '<div class="wide"><small>Con</small><b>' + kids.map(esc).join(' · ') + '</b></div>' : '') +
    (p.note ? '<div class="wide"><small>Ghi chú</small><p>' + esc(p.note) + '</p></div>' : '') + '</div>';
}
function openDetail(p) {
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop'; modal.id = 'person-detail';
  modal.innerHTML = '<section class="modal-card"><div class="modal-head"><span class="eyebrow">HỒ SƠ THÀNH VIÊN</span><button id="detail-close" type="button" class="secondary">Đóng</button></div>' +
    (p.photo ? '<img class="detail-photo" src="' + esc(p.photo) + '" alt="Ảnh ' + esc(p.name) + '">' : '') +
    '<h2>' + esc(p.name) + '</h2>' + detailHtml(p) +
    ((isOwner() || canSuggest()) ? '<button id="detail-edit" class="gold block-btn" type="button">Sửa hồ sơ / gửi đề xuất</button>' : '') +
    '</section>';
  document.body.append(modal);
  $('#detail-close', modal).onclick = () => modal.remove();
  modal.onclick = e => { if (e.target === modal) modal.remove(); };
  const edit = $('#detail-edit', modal);
  if (edit) edit.onclick = () => { modal.remove(); tab = 'members'; show(); openEditor(p); };
}
async function compressPhoto(file) {
  if (!file || !file.size) return '';
  if (!file.type.startsWith('image/')) throw new Error('Tệp ảnh không hợp lệ.');
  const source = await new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file);
  });
  const img = new Image();
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = source; });
  const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale)); canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.78);
}
function openEditor(p) {
  const host = $('#editor');
  if (!host) return;
  host.innerHTML = '<div class="editor-panel"><div class="section-heading"><div><span class="eyebrow">' + (p ? 'CHỈNH SỬA' : 'HỒ SƠ MỚI') + '</span><h2>' + (p ? esc(p.name) : 'Thêm thành viên') + '</h2></div></div>' + personForm(p, !!p) + '</div>';
  $('#cancel-edit', host).onclick = () => { host.innerHTML = ''; };
  if (p) $('#request-delete', host).onclick = async () => {
    const ok = confirm(isOwner() ? 'Xóa hồ sơ này khỏi cây gia phả?' : 'Gửi đề xuất xóa hồ sơ này cho chủ gia đình?');
    if (!ok) return;
    try {
      if (isOwner()) {
        const { error } = await db.from('family_members').delete().eq('id', p.id).eq('family_id', family.id);
        if (error) throw error;
        await logAction('Xóa thành viên', { member_id: p.id, name: p.name });
        toast('Đã xóa hồ sơ.');
      } else {
        const { error } = await db.from('family_proposals').insert({
          family_id: family.id, submitted_by: user.id, action: 'delete', member_id: p.id, old_person: p
        });
        if (error) throw error;
        await logAction('Gửi đề xuất xóa', { member_id: p.id, name: p.name });
        toast('Đã gửi đề xuất cho chủ gia đình.');
      }
      await refresh();
    } catch (e) { toast(e.message || 'Không thể thực hiện thao tác.'); }
  };
  $('#person-form', host).onsubmit = async event => {
    event.preventDefault();
    const submit = $('button[type="submit"]', event.target); submit.disabled = true; submit.textContent = 'Đang lưu…';
    try {
      const fd = new FormData(event.target);
      const parent1 = fd.get('parent1') || '';
      const parent2 = fd.get('parent2') || '';
      if (parent1 && parent2 && parent1 === parent2) throw new Error('Hai ô cha/mẹ không được chọn cùng một người.');
      if (parent1 === p?.id || parent2 === p?.id) throw new Error('Một người không thể là cha/mẹ của chính mình.');
      const photoFile = fd.get('photo');
      const photo = photoFile?.size ? await compressPhoto(photoFile) : (p?.photo || '');
      const person = {
        name: String(fd.get('name') || '').trim(), title: String(fd.get('title') || '').trim(),
        gender: fd.get('gender') || '', birth: fd.get('birth') || '', death: fd.get('death') || '',
        status: fd.get('status') || 'alive', hometown: String(fd.get('hometown') || '').trim(),
        note: String(fd.get('note') || '').trim(), photo,
        parentIds: [parent1, parent2].filter(Boolean), spouseId: fd.get('spouseId') || ''
      };
      if (!person.name) throw new Error('Đại ca cần nhập họ và tên.');
      if (person.status === 'deceased' && !person.death) person.death = '';
      if (isOwner()) {
        if (p) {
          const { error } = await db.from('family_members').update({ person, updated_at: new Date().toISOString() }).eq('id', p.id).eq('family_id', family.id);
          if (error) throw error;
          await logAction('Cập nhật thành viên', { member_id: p.id, name: person.name });
        } else {
          const { error } = await db.from('family_members').insert({ family_id: family.id, person });
          if (error) throw error;
          await logAction('Thêm thành viên', { name: person.name });
        }
        toast('Đã lưu hồ sơ chính thức.');
      } else if (canSuggest()) {
        const { error } = await db.from('family_proposals').insert({
          family_id: family.id, submitted_by: user.id, action: p ? 'update' : 'add',
          member_id: p?.id || null, proposed_person: person, old_person: p || null
        });
        if (error) throw error;
        await logAction(p ? 'Gửi đề xuất chỉnh sửa' : 'Gửi đề xuất thêm', { member_id: p?.id || null, name: person.name });
        toast('Đã gửi đề xuất cho chủ gia đình duyệt.');
      } else throw new Error('Tài khoản này chỉ có quyền xem.');
      await refresh();
    } catch (e) {
      toast(e.message || 'Không thể lưu hồ sơ.'); submit.disabled = false; submit.textContent = isOwner() ? 'Lưu hồ sơ' : 'Gửi chủ gia đình duyệt';
    }
  };
}
async function refresh() { await load(); show(); }
function renderMembers(host) {
  const canEdit = isOwner() || canSuggest();
  host.innerHTML = '<section class="panel"><div class="section-heading"><div><span class="eyebrow">DANH SÁCH GIA ĐÌNH</span><h2>Thành viên</h2></div>' +
    (canEdit ? '<button id="add-person" class="gold">+ Thêm người</button>' : '') + '</div>' +
    '<p class="muted">' + (isOwner() ? 'Đại ca có thể cập nhật trực tiếp hồ sơ chính thức.' : canSuggest() ? 'Mọi thay đổi sẽ được gửi chủ gia đình duyệt.' : 'Tài khoản này chỉ có quyền xem.') + '</p>' +
    '<input id="member-search" class="search-box" placeholder="Tìm theo họ tên, quê quán, danh xưng…">' +
    '<div id="member-list" class="member-list">' + memberListHtml(people) + '</div><div id="editor"></div></section>';
  if (canEdit) $('#add-person').onclick = () => openEditor(null);
  $('#member-search').oninput = e => { const q = e.target.value.trim().toLocaleLowerCase('vi'); $('#member-list').innerHTML = memberListHtml(people.filter(p => [p.name,p.title,p.hometown].join(' ').toLocaleLowerCase('vi').includes(q))); bindMemberButtons(); };
  bindMemberButtons();
}
function memberListHtml(list) {
  if (!list.length) return '<div class="empty">Không tìm thấy thành viên.</div>';
  return list.map(p => '<div class="member-line"><span class="member-name ' + (p.status === 'deceased' ? 'state-dead' : 'state-alive') + '">' + esc(p.name) + '</span><span class="member-meta">' + (p.title ? esc(p.title) : '') + '</span><button class="secondary" data-open-member="' + esc(p.id) + '">Hồ sơ</button></div>').join('');
}
function bindMemberButtons() {
  document.querySelectorAll('[data-open-member]').forEach(b => b.onclick = () => { const p = people.find(x => x.id === b.dataset.openMember); if (p) openDetail(p); });
}
function proposalCard(p) {
  const action = {add:'Thêm thành viên',update:'Sửa hồ sơ',delete:'Xóa thành viên'}[p.action] || p.action;
  const status = {pending:'Chờ duyệt',approved:'Đã duyệt',rejected:'Từ chối'}[p.status] || p.status;
  const proposed = p.proposed_person || p.old_person || {};
  const current = p.member_id ? people.find(x => x.id === p.member_id) : null;
  const conflict = p.status === 'pending' && p.action !== 'add' && current && p.old_person && stableStringify(current) !== stableStringify({ ...p.old_person, id: current.id });
  return '<article class="proposal"><div class="proposal-top"><h3>' + esc(action) + ' · ' + esc(proposed.name || current?.name || 'Hồ sơ') + '</h3><span class="badge ' + (p.status === 'approved' ? 'ok' : p.status === 'rejected' ? 'no' : '') + '">' + esc(status) + '</span></div>' +
    '<p class="muted">' + new Date(p.created_at).toLocaleString('vi-VN') + '</p>' +
    (conflict ? '<div class="conflict-note">Hồ sơ này đã thay đổi sau khi gửi đề xuất. Hãy kiểm tra kỹ trước khi duyệt.</div>' : '') +
    '<details><summary>Xem nội dung đề xuất</summary><pre>' + esc(JSON.stringify(proposed, null, 2)) + '</pre></details>' +
    (isOwner() && p.status === 'pending' ? '<div class="actions"><button data-review-yes="' + esc(p.id) + '">Duyệt đề xuất</button><button class="danger" data-review-no="' + esc(p.id) + '">Từ chối</button></div>' : '') + '</article>';
}
function stableStringify(value) {
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
function renderProposals(host) {
  const list = proposals.filter(p => isOwner() || p.submitted_by === user.id);
  host.innerHTML = '<section class="panel"><span class="eyebrow">KIỂM SOÁT THAY ĐỔI</span><h2>' + (isOwner() ? 'Đề xuất cần duyệt' : 'Đề xuất của tôi') + '</h2><p class="muted">' +
    (isOwner() ? 'Dữ liệu gia phả chỉ đổi khi chủ gia đình chấp nhận đề xuất.' : 'Theo dõi các đề xuất đã gửi. Chủ gia đình sẽ xem xét trước khi áp dụng.') +
    '</p>' + (list.length ? list.map(proposalCard).join('') : '<div class="empty">Chưa có đề xuất nào.</div>') + '</section>';
  document.querySelectorAll('[data-review-yes]').forEach(b => b.onclick = () => reviewProposal(b.dataset.reviewYes, true));
  document.querySelectorAll('[data-review-no]').forEach(b => b.onclick = () => reviewProposal(b.dataset.reviewNo, false));
}
async function reviewProposal(id, accept) {
  const proposal = proposals.find(x => x.id === id);
  if (!proposal || proposal.status !== 'pending' || !isOwner()) return;
  try {
    if (accept) {
      const current = proposal.member_id ? people.find(x => x.id === proposal.member_id) : null;
      if (proposal.action !== 'add' && proposal.old_person && current &&
          stableStringify(current) !== stableStringify({ ...proposal.old_person, id: current.id })) {
        if (!confirm('Hồ sơ đã thay đổi kể từ lúc gửi đề xuất. Vẫn áp dụng nội dung đề xuất và ghi đè thay đổi hiện tại?')) return;
      }
      if (proposal.action === 'add') {
        const { error } = await db.from('family_members').insert({ family_id: family.id, person: proposal.proposed_person });
        if (error) throw error;
      } else if (proposal.action === 'update') {
        if (!current) throw new Error('Không tìm thấy thành viên cần sửa. Đề xuất được giữ nguyên để kiểm tra.');
        const { error } = await db.from('family_members').update({ person: proposal.proposed_person, updated_at: new Date().toISOString() }).eq('id', proposal.member_id).eq('family_id', family.id);
        if (error) throw error;
      } else if (proposal.action === 'delete') {
        if (!current) throw new Error('Thành viên đã được xóa trước đó. Đề xuất được giữ nguyên.');
        const { error } = await db.from('family_members').delete().eq('id', proposal.member_id).eq('family_id', family.id);
        if (error) throw error;
      }
    }
    const { error: statusError } = await db.from('family_proposals').update({
      status: accept ? 'approved' : 'rejected', reviewed_at: new Date().toISOString()
    }).eq('id', id);
    if (statusError) throw statusError;
    await logAction(accept ? 'Duyệt đề xuất' : 'Từ chối đề xuất', { proposal_id: id, action: proposal.action, member_id: proposal.member_id });
    toast(accept ? 'Đã duyệt đề xuất.' : 'Đã từ chối đề xuất.');
    await refresh();
  } catch (e) { toast(e.message || 'Không thể xử lý đề xuất.'); }
}
function renderAccess(host) {
  host.innerHTML = '<section class="panel"><span class="eyebrow">QUYỀN TRUY CẬP</span><h2>Quản lý người trong gia đình</h2>' +
    '<p class="muted">Chỉ tài khoản chủ sở hữu mới được cấp hoặc thu hồi quyền. Người thân phải có tài khoản đăng nhập trước khi thêm vào danh sách này.</p>' +
    '<form id="access-form" class="access-form"><label class="field">Mã tài khoản người thân (User ID)<input name="user_id" required placeholder="Dán mã UUID tài khoản"></label>' +
    '<label class="field">Quyền truy cập<select name="role"><option value="contributor">Người thân – được gửi đề xuất</option></select></label><button class="gold">Cấp quyền</button></form>' +
    '<div class="notice">Bước 1: <a class="text-link" href="https://supabase.com/dashboard/project/gxjtftjjrktjjwtiycvp/auth/users" target="_blank" rel="noopener">Mở trang mời tài khoản người thân</a> trong Supabase. Bước 2: sau khi tạo tài khoản, dán User ID vào ô trên để cấp quyền. Ứng dụng không lưu khóa quản trị bí mật trong trình duyệt.</div>' +
    '<h3>Danh sách đã cấp quyền</h3>' +
    (accessList.length ? '<div class="access-list">' + accessList.map(a => '<div class="access-row"><div><b>' + esc(a.user_id) + '</b><small>' + (a.role === 'viewer' ? 'Chỉ xem' : 'Được gửi đề xuất') + '</small></div><button class="danger" data-revoke="' + esc(a.user_id) + '">Thu hồi</button></div>').join('') + '</div>' : '<div class="empty">Chưa cấp quyền cho người thân nào.</div>') +
    '<h3>Đổi tên gia đình</h3><form id="family-name-form" class="inline-form"><input name="family_name" value="' + esc(family.family_name || FAMILY_NAME) + '" maxlength="100" required><button class="secondary">Lưu tên</button></form></section>';
  $('#access-form').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target), id = String(fd.get('user_id') || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) { toast('Mã tài khoản phải có dạng UUID.'); return; }
    if (id === family.owner_id) { toast('Đây là tài khoản chủ sở hữu rồi.'); return; }
    try {
      const { error } = await db.from('family_access').upsert({ family_id: family.id, user_id: id, role: fd.get('role') }, { onConflict: 'family_id,user_id' });
      if (error) throw error;
      await logAction('Cấp / đổi quyền truy cập', { user_id: id, role: fd.get('role') });
      toast('Đã cập nhật quyền truy cập.'); await refresh();
    } catch (err) { toast(err.message || 'Không cấp được quyền.'); }
  };
  document.querySelectorAll('[data-revoke]').forEach(b => b.onclick = async () => {
    if (!confirm('Thu hồi quyền truy cập của tài khoản này?')) return;
    try {
      const { error } = await db.from('family_access').delete().eq('family_id', family.id).eq('user_id', b.dataset.revoke);
      if (error) throw error;
      await logAction('Thu hồi quyền truy cập', { user_id: b.dataset.revoke });
      toast('Đã thu hồi quyền.'); await refresh();
    } catch (err) { toast(err.message || 'Không thể thu hồi quyền.'); }
  });
  $('#family-name-form').onsubmit = async e => {
    e.preventDefault();
    const name = String(new FormData(e.target).get('family_name') || '').trim();
    if (!name) return;
    try {
      const { error } = await db.from('family_settings').update({ family_name: name }).eq('id', family.id);
      if (error) throw error;
      await logAction('Đổi tên gia đình', { family_name: name });
      toast('Đã đổi tên gia đình.'); await refresh();
    } catch (err) { toast(err.message || 'Không thể đổi tên.'); }
  };
}
function renderHistory(host) {
  host.innerHTML = '<section class="panel"><span class="eyebrow">THEO DÕI THAY ĐỔI</span><h2>Nhật ký hoạt động</h2><p class="muted">Lưu lại thao tác thêm, sửa, xóa, duyệt và thay đổi quyền truy cập.</p>' +
    (auditRows.length ? '<div class="history-list">' + auditRows.map(a => '<article class="history-row"><time>' + new Date(a.created_at).toLocaleString('vi-VN') + '</time><b>' + esc(a.action) + '</b><small>Mã tài khoản: ' + esc(a.actor_id) + '</small><details><summary>Chi tiết</summary><pre>' + esc(JSON.stringify(a.detail || {}, null, 2)) + '</pre></details></article>').join('') + '</div>' : '<div class="empty">Chưa có hoạt động được ghi lại.</div>') + '</section>';
}
function renderBackup(host) {
  host.innerHTML = '<section class="panel"><span class="eyebrow">AN TOÀN DỮ LIỆU</span><h2>Sao lưu và khôi phục</h2>' +
    '<p class="muted">Bản sao lưu chứa danh sách thành viên, quan hệ, ảnh trong hồ sơ và các đề xuất. Hãy tải về thiết bị riêng và cất giữ an toàn.</p>' +
    '<div class="backup-actions"><button id="download-backup" class="gold">Tải bản sao lưu JSON</button><button id="print-tree" class="secondary">In cây gia phả</button></div>' +
    '<hr><h3>Khôi phục từ bản sao lưu</h3><p class="muted">Khôi phục theo kiểu nhập gộp: hồ sơ trong tệp sẽ được thêm hoặc cập nhật theo mã hồ sơ, không tự xóa người đang có trên hệ thống.</p>' +
    '<label class="field">Chọn tệp sao lưu JSON<input id="backup-file" type="file" accept=".json,application/json"></label><button id="restore-backup">Khôi phục dữ liệu</button>' +
    '<div class="notice">Nên tải một bản sao lưu hiện tại trước khi khôi phục. Ảnh chân dung được lưu kèm dữ liệu nên tệp có thể khá lớn.</div></section>';
  $('#download-backup').onclick = () => {
    const payload = { format: 'gia-pha-os-backup', version: 1, family_id: family.id, family_name: family.family_name, exported_at: new Date().toISOString(), members: memberRows, proposals };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = 'gia-pha-sao-luu-' + new Date().toISOString().slice(0,10) + '.json'; a.click(); URL.revokeObjectURL(url);
    logAction('Tải bản sao lưu', { members: memberRows.length }); toast('Đã tạo tệp sao lưu.');
  };
  $('#print-tree').onclick = () => window.print();
  $('#restore-backup').onclick = async () => {
    const file = $('#backup-file').files[0];
    if (!file) { toast('Đại ca hãy chọn tệp JSON trước.'); return; }
    if (!confirm('Nhập gộp dữ liệu từ bản sao lưu này? Hồ sơ trùng mã sẽ được cập nhật.')) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.format !== 'gia-pha-os-backup' || data.version !== 1 || data.family_id !== family.id || !Array.isArray(data.members)) throw new Error('Tệp sao lưu không đúng định dạng hoặc thuộc gia đình khác.');
      const rows = data.members.map(row => ({ id: row.id, family_id: family.id, person: row.person, updated_at: new Date().toISOString() }));
      if (rows.some(row => !row.id || !row.person || typeof row.person !== 'object')) throw new Error('Tệp có hồ sơ không hợp lệ.');
      const { error } = await db.from('family_members').upsert(rows, { onConflict: 'id' });
      if (error) throw error;
      const restoredProposals = Array.isArray(data.proposals) ? data.proposals : [];
      if (restoredProposals.length) {
        const proposalRows = restoredProposals.map(row => ({
          id: row.id, family_id: family.id, submitted_by: row.submitted_by, action: row.action,
          member_id: row.member_id || null, proposed_person: row.proposed_person || null,
          old_person: row.old_person || null, status: row.status || 'pending',
          owner_note: row.owner_note || null, created_at: row.created_at || new Date().toISOString(),
          reviewed_at: row.reviewed_at || null
        }));
        const { error: proposalError } = await db.from('family_proposals').upsert(proposalRows, { onConflict: 'id' });
        if (proposalError) throw proposalError;
      }
      await logAction('Khôi phục sao lưu dạng nhập gộp', { restored_members: rows.length, restored_proposals: restoredProposals.length, file: file.name });
      toast('Đã khôi phục ' + rows.length + ' hồ sơ.'); await refresh();
    } catch (e) { toast(e.message || 'Không thể khôi phục dữ liệu.'); }
  };
}
function show() {
  const pending = proposals.filter(x => x.status === 'pending').length;
  const tabs = [
    ['tree','Cây gia phả'], ['members','Thành viên'], ['assistant','Trợ lý'], ['proposals',isOwner() ? 'Duyệt đề xuất' : 'Đề xuất của tôi']
  ];
  if (isOwner()) tabs.push(['access','Phân quyền'], ['history','Nhật ký'], ['backup','Sao lưu']);
  app.innerHTML = '<div class="shell"><header class="hero"><div class="seal">族</div><div><h1>' + esc(family.family_name || FAMILY_NAME) + '</h1><p>Gia phả riêng tư · Kết nối các thế hệ</p></div><div class="right"><span class="role-chip">' + (isOwner() ? 'Chủ sở hữu' : role === 'viewer' ? 'Chỉ xem' : 'Thành viên') + '</span><button class="secondary" id="logout">Thoát</button></div></header>' +
    '<nav class="nav">' + tabs.map(([id,label]) => '<button data-tab="' + id + '" class="' + (tab === id ? 'active' : 'secondary') + '">' + label + (id === 'proposals' && isOwner() && pending ? ' (' + pending + ')' : '') + '</button>').join('') + '</nav>' +
    '<section class="panel stats-panel"><div class="stats"><div class="stat"><b>' + people.length + '</b><span>Thành viên chính thức</span></div><div class="stat"><b>' + pending + '</b><span>Đề xuất chờ duyệt</span></div><div class="stat"><b>' + people.filter(p => p.status !== 'deceased').length + '</b><span>Đang còn sống</span></div></div></section><div id="content"></div></div>';
  $('#logout').onclick = async () => { await db.auth.signOut(); location.reload(); };
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; show(); });
  const host = $('#content');
  if (tab === 'tree') {
    host.innerHTML = '<section class="panel"><div class="section-heading"><div><span class="eyebrow">SƠ ĐỒ DÒNG HỌ</span><h2>Cây gia phả</h2></div>' + (isOwner() || canSuggest() ? '<button class="gold" id="quick-add">+ Thêm người</button>' : '') + '</div><p class="muted">Chạm vào từng người để xem hồ sơ. Có thể kéo ngang để xem các nhánh gia đình.</p><div class="tree">' + renderTree() + '</div></section>';
    if ($('#quick-add')) $('#quick-add').onclick = () => { tab = 'members'; show(); openEditor(null); };
    document.querySelectorAll('[data-person]').forEach(b => b.onclick = () => { const p = people.find(x => x.id === b.dataset.person); if (p) openDetail(p); });
  } else if (tab === 'members') renderMembers(host);
  else if (tab === 'assistant') renderAssistant(host, people);
  else if (tab === 'proposals') renderProposals(host);
  else if (tab === 'access' && isOwner()) renderAccess(host);
  else if (tab === 'history' && isOwner()) renderHistory(host);
  else if (tab === 'backup' && isOwner()) renderBackup(host);
  else { tab = 'tree'; show(); }
}
function login() {
  app.innerHTML = '<div class="login"><section class="panel"><div class="seal">族</div><h1>Gia Phả Gia Đình</h1><p class="muted">Không gian riêng tư dành cho người thân được chủ gia đình cấp quyền.</p><form id="login-form">' +
    field('Email đăng nhập', 'email', '', 'email') + field('Mật khẩu', 'password', '', 'password') + '<button type="submit" class="gold block-btn">Đăng nhập</button></form></section></div>';
  $('#login-form').onsubmit = async e => {
    e.preventDefault(); const button = $('button[type="submit"]', e.target); button.disabled = true; button.textContent = 'Đang đăng nhập…';
    const fd = new FormData(e.target);
    const { error } = await db.auth.signInWithPassword({ email: fd.get('email'), password: fd.get('password') });
    if (error) { toast(error.message); button.disabled = false; button.textContent = 'Đăng nhập'; }
    else location.reload();
  };
}
async function start() {
  if (!configured) {
    app.innerHTML = '<div class="login"><section class="panel"><h1>Gia Phả Gia Đình</h1><p class="muted">Ứng dụng chưa được cấu hình kết nối cơ sở dữ liệu.</p></section></div>'; return;
  }
  db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data, error } = await db.auth.getSession();
  if (error) throw error;
  if (!data.session) { login(); return; }
  user = data.session.user;
  try { await load(); show(); }
  catch (e) {
    const diagnostic = 'Email: ' + (user?.email || '') + ' | User ID: ' + (user?.id || '') + ' | Owner ID: ' + (family?.owner_id || '') + ' | Family ID: ' + FAMILY_ID + ' | Lỗi: ' + (e.message || 'không rõ');
    app.innerHTML = '<div class="login"><section class="panel"><h2>Không thể mở gia phả</h2><p class="muted">' + esc(e.message) + '</p><button class="gold" id="copy-diagnostic">Sao chép thông tin lỗi</button><button class="secondary" id="logout-error">Thoát</button></section></div>';
    $('#copy-diagnostic').onclick = () => navigator.clipboard?.writeText(diagnostic).then(() => toast('Đã sao chép.')).catch(() => toast(diagnostic));
    $('#logout-error').onclick = async () => { await db.auth.signOut(); location.reload(); };
  }
}
start().catch(e => { app.innerHTML = '<div class="login"><section class="panel">' + esc(e.message || 'Có lỗi khi mở ứng dụng.') + '</section></div>'; });
