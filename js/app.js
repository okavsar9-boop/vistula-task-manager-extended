import * as api from './api.js';

const $ = (id) => document.getElementById(id);

const state = {
  categories: [],
  tasks: [],
  filters: { categoryId: 'all', status: 'all' },
  editingCategory: null, // id of the category being renamed, if any
};

// ---- Helpers ----------------------------------------------------------------
let toastTimer;
function toast(message, isError = false) {
  const el = $('toast');
  el.textContent = message;
  el.classList.toggle('error', isError);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 4000);
}

function describeError(err) {
  if (err.code === '23505') return 'That category already exists.';
  if (err.code === '23503') return 'The selected category does not exist.';
  return err.message || 'Something went wrong.';
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text; // textContent => no HTML injection
  return node;
}

function fillCategorySelect(select, { withAll = false, selected } = {}) {
  select.replaceChildren();
  if (withAll) select.append(new Option('All categories', 'all'));
  for (const c of state.categories) select.append(new Option(c.name, c.id));
  if (selected !== undefined) select.value = String(selected);
}

// ---- Rendering --------------------------------------------------------------
function renderCategories() {
  const taskSel = $('task-category');
  const keepTask = taskSel.value;
  fillCategorySelect(taskSel);
  if (keepTask) taskSel.value = keepTask;
  if (!taskSel.value && taskSel.options.length) taskSel.selectedIndex = 0; // chosen category was deleted

  const filterSel = $('filter-category');
  fillCategorySelect(filterSel, { withAll: true, selected: state.filters.categoryId });

  renderCategoryList();
}

function categoryButton(label, action, className, name) {
  const b = el('button', `btn ${className} small-btn`, label);
  b.type = 'button';
  b.dataset.action = action;
  b.setAttribute('aria-label', `${label} category "${name}"`);
  return b;
}

function renderCategoryList() {
  const list = $('category-list');
  list.replaceChildren();
  $('category-count').textContent = String(state.categories.length);
  for (const c of state.categories) {
    const li = el('li', `cat c${c.id % 6}`);
    li.dataset.id = c.id;
    li.append(el('span', 'cat-dot'));
    if (state.editingCategory === c.id) {
      const input = el('input', 'cat-input');
      input.value = c.name;
      input.maxLength = 50;
      input.setAttribute('aria-label', `New name for category "${c.name}"`);
      li.append(input,
        categoryButton('Save', 'save', 'btn-secondary', c.name),
        categoryButton('Cancel', 'cancel', 'btn-ghost', c.name));
    } else {
      li.append(el('span', 'cat-name', c.name),
        categoryButton('Edit', 'edit', 'btn-ghost', c.name),
        categoryButton('Delete', 'delete', 'btn-danger', c.name));
    }
    list.append(li);
  }
  const editing = list.querySelector('.cat-input');
  if (editing) { editing.focus(); editing.select(); }
}

function groupTitle(text) {
  const li = el('li', 'group-title', text);
  li.setAttribute('role', 'presentation');
  return li;
}

function renderTasks() {
  const list = $('task-list');
  list.replaceChildren();
  list.setAttribute('aria-busy', 'false');

  // The database returns incomplete tasks first, then completed ones.
  const openCount = state.tasks.filter((t) => !t.completed).length;
  const doneCount = state.tasks.length - openCount;
  let lastGroup = null;

  for (const t of state.tasks) {
    const group = t.completed ? 'done' : 'todo';
    if (group !== lastGroup) {
      list.append(groupTitle(group === 'todo' ? `To do · ${openCount}` : `Completed · ${doneCount}`));
      lastGroup = group;
    }
    // Each category gets a stable colour (6-colour palette in the CSS).
    const colour = `c${t.category_id % 6}`;
    const li = el('li', `task ${colour}${t.completed ? ' done' : ''}`);
    li.dataset.id = t.id;

    const check = el('input');
    check.type = 'checkbox';
    check.checked = t.completed;
    check.className = 'task-check';
    check.setAttribute('aria-label', `Mark "${t.title}" as ${t.completed ? 'incomplete' : 'completed'}`);

    const body = el('div', 'task-body');
    body.append(el('p', 'task-title', t.title));
    if (t.description) body.append(el('p', 'task-desc', t.description));
    body.append(el('span', `badge ${colour}`, t.categories?.name ?? 'No category'));

    const actions = el('div', 'task-actions');
    const edit = el('button', 'btn btn-ghost', 'Edit');
    edit.type = 'button';
    edit.dataset.action = 'edit';
    edit.setAttribute('aria-label', `Edit "${t.title}"`);
    const del = el('button', 'btn btn-danger', 'Delete');
    del.type = 'button';
    del.dataset.action = 'delete';
    del.setAttribute('aria-label', `Delete "${t.title}"`);
    actions.append(edit, del);

    li.append(check, body, actions);
    list.append(li);
  }

  $('empty-state').hidden = state.tasks.length > 0;
  const n = state.tasks.length;
  $('result-count').textContent = `${n} task${n === 1 ? '' : 's'}`;
}

// ---- Data loading -----------------------------------------------------------
async function loadCategories() {
  state.categories = await api.getCategories();
  renderCategories();
}

async function loadTasks() {
  $('task-list').setAttribute('aria-busy', 'true');
  state.tasks = await api.getTasks(state.filters);
  renderTasks();
}

async function safely(action, successMessage) {
  try {
    await action();
    if (successMessage) toast(successMessage);
  } catch (err) {
    toast(describeError(err), true);
  }
}

// ---- Category actions ---------------------------------------------------------
const NOT_ENABLED = 'This action is not enabled in the database yet. Run database.sql in Supabase.';

async function saveCategory(category, rawName) {
  const name = rawName.trim();
  if (!name) return toast('The category name cannot be empty.', true);
  if (name === category.name) {
    state.editingCategory = null;
    return renderCategoryList();
  }
  try {
    const updated = await api.updateCategory(category.id, name);
    if (updated.length === 0) throw Object.assign(new Error(NOT_ENABLED), { status: 401 });
    state.editingCategory = null;
    await loadCategories();
    await loadTasks(); // task badges show the new name
    toast(`Category renamed to "${name}".`);
  } catch (err) {
    toast(err.status === 401 || err.status === 403 || err.code === '42501' ? NOT_ENABLED : describeError(err), true);
  }
}

async function removeCategory(category) {
  if (!confirm(`Delete the category "${category.name}"?`)) return;
  try {
    const deleted = await api.deleteCategory(category.id);
    if (deleted.length === 0) throw Object.assign(new Error(NOT_ENABLED), { status: 401 });
    if (String(state.filters.categoryId) === String(category.id)) state.filters.categoryId = 'all';
    await loadCategories();
    await loadTasks();
    toast(`Category "${category.name}" was deleted.`);
  } catch (err) {
    if (err.code === '23503') {
      toast(`"${category.name}" still has tasks. Move or delete them first.`, true);
    } else if (err.status === 401 || err.status === 403 || err.code === '42501') {
      toast(NOT_ENABLED, true);
    } else {
      toast(describeError(err), true);
    }
  }
}

// ---- Events -----------------------------------------------------------------
function bindEvents() {
  $('task-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('task-title').value.trim();
    if (!title) return toast('Please enter a title.', true);
    if (!$('task-category').value) return toast('Create a category first.', true);
    const description = $('task-description').value.trim();
    safely(async () => {
      await api.createTask({
        title,
        description: description || null,
        category_id: Number($('task-category').value),
      });
      $('task-form').reset();
      await loadTasks();
    }, 'Task added');
  });

  $('category-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('category-name').value.trim();
    if (!name) return toast('Please enter a category name.', true);
    safely(async () => {
      const [created] = await api.createCategory(name);
      $('category-form').reset();
      await loadCategories();
      $('task-category').value = String(created.id);
    }, 'Category added');
  });

  // Categories: edit / save / cancel / delete (event delegation on the list)
  $('category-list').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const row = btn.closest('.cat');
    const id = Number(row.dataset.id);
    const category = state.categories.find((c) => c.id === id);
    switch (btn.dataset.action) {
      case 'edit': state.editingCategory = id; renderCategoryList(); break;
      case 'cancel': state.editingCategory = null; renderCategoryList(); break;
      case 'save': saveCategory(category, row.querySelector('.cat-input').value); break;
      case 'delete': removeCategory(category); break;
    }
  });

  $('category-list').addEventListener('keydown', (e) => {
    if (!e.target.matches('.cat-input')) return;
    const id = Number(e.target.closest('.cat').dataset.id);
    if (e.key === 'Enter') {
      e.preventDefault();
      saveCategory(state.categories.find((c) => c.id === id), e.target.value);
    } else if (e.key === 'Escape') {
      state.editingCategory = null;
      renderCategoryList();
    }
  });

  $('filter-category').addEventListener('change', (e) => {
    state.filters.categoryId = e.target.value;
    safely(loadTasks);
  });

  $('filter-status').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-status]');
    if (!btn) return;
    state.filters.status = btn.dataset.status;
    for (const b of $('filter-status').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(b === btn));
    }
    safely(loadTasks);
  });

  $('task-list').addEventListener('change', (e) => {
    if (!e.target.matches('.task-check')) return;
    const id = e.target.closest('.task').dataset.id;
    const completed = e.target.checked;
    safely(async () => {
      await api.updateTask(id, { completed });
      await loadTasks();
    });
  });

  $('task-list').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = Number(btn.closest('.task').dataset.id);
    const task = state.tasks.find((t) => t.id === id);
    if (btn.dataset.action === 'edit') openEditor(task);
    if (btn.dataset.action === 'delete') {
      if (!confirm(`Delete "${task.title}"?`)) return;
      safely(async () => {
        await api.deleteTask(id);
        await loadTasks();
      }, 'Task deleted');
    }
  });

  // Edit dialog
  $('edit-cancel').addEventListener('click', () => $('edit-dialog').close());
  $('edit-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('edit-title').value.trim();
    if (!title) return toast('Title cannot be empty.', true);
    const id = $('edit-dialog').dataset.id;
    safely(async () => {
      await api.updateTask(id, {
        title,
        description: $('edit-description').value.trim() || null,
        category_id: Number($('edit-category').value),
      });
      $('edit-dialog').close();
      await loadTasks();
    }, 'Task updated');
  });
}

function openEditor(task) {
  $('edit-dialog').dataset.id = task.id;
  $('edit-title').value = task.title;
  $('edit-description').value = task.description ?? '';
  fillCategorySelect($('edit-category'), { selected: task.category_id });
  $('edit-dialog').showModal();
  $('edit-title').focus();
}

// ---- Start ------------------------------------------------------------------
async function init() {
  api.setRequestListener(({ method, path, status }) => {
    $('last-request').textContent = `${method} ${path}  →  ${status}`;
  });
  bindEvents();

  try {
    await api.loadConfig();
  } catch (err) {
    return toast(err.message, true);
  }
  if (!api.isConfigured()) {
    $('setup-banner').hidden = false;
    $('task-list').setAttribute('aria-busy', 'false');
    return;
  }
  try {
    await loadCategories();
    await loadTasks();
  } catch (err) {
    toast(describeError(err), true);
  }
}

init();
