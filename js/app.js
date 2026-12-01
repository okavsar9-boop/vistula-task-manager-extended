import * as api from './api.js';

const $ = (id) => document.getElementById(id);

const state = {
  categories: [],
  tasks: [],
  filters: { categoryId: 'all', status: 'all' },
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

function renderCategoryList() {
  const list = $('category-list');
  list.replaceChildren();
  for (const c of state.categories) {
    const li = el('li', `cat c${c.id % 6}`);
    li.dataset.id = c.id;
    li.append(el('span', 'cat-dot'), el('span', 'cat-name', c.name));
    const del = el('button', 'btn btn-danger small-btn', 'Delete');
    del.type = 'button';
    del.setAttribute('aria-label', `Delete category "${c.name}"`);
    li.append(del);
    list.append(li);
  }
}

function renderTasks() {
  const list = $('task-list');
  list.replaceChildren();
  list.setAttribute('aria-busy', 'false');

  for (const t of state.tasks) {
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

  $('category-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const id = Number(btn.closest('.cat').dataset.id);
    const category = state.categories.find((c) => c.id === id);
    if (!confirm(`Delete the category "${category.name}"?`)) return;
    try {
      const deleted = await api.deleteCategory(id);
      if (deleted.length === 0) {
        // The request was accepted but the database policy removed nothing.
        throw new Error('Deleting categories is not enabled in the database yet (see database.sql).');
      }
      if (String(state.filters.categoryId) === String(id)) state.filters.categoryId = 'all';
      await loadCategories();
      await loadTasks();
      toast(`Category "${category.name}" was deleted.`);
    } catch (err) {
      if (err.code === '23503') {
        toast(`"${category.name}" still has tasks. Move or delete them first.`, true);
      } else if (err.status === 401 || err.status === 403 || err.code === '42501') {
        toast('Deleting categories is not enabled in the database yet (see database.sql).', true);
      } else {
        toast(describeError(err), true);
      }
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
