import pool from '../../lib/db';
import ModelsClient from './ModelsClient';

async function getCategories() {
  try {
    const res = await pool.query(`
      SELECT c.*, COUNT(mc.model_id) as model_count
      FROM categories c
      LEFT JOIN model_categories mc ON mc.category_id = c.id
      WHERE c.parent_id IS NULL
      GROUP BY c.id
      ORDER BY c.position ASC, c.name ASC
    `);
    return res.rows;
  } catch (e) {
    console.error(e.message);
    return [];
  }
}

async function getModels({ categoryId, sort, q, page }) {
  const limit = 30;
  const offset = (page - 1) * limit;

  const orderMap = {
    trending:   '(like_count + download_count * 0.5) DESC',
    latest:     'released_at DESC',
    downloaded: 'download_count DESC',
    liked:      'like_count DESC',
    printed:    'print_count DESC',
  };
  const orderBy = orderMap[sort] || orderMap.trending;

  try {
    const params = [];
    let idx = 1;
    const conditions = [];

    // Build JOIN + WHERE
    let joinCat = '';
    if (categoryId) {
      joinCat = 'INNER JOIN model_categories mc ON mc.model_id = m.id';
      conditions.push(`mc.category_id = $${idx++}`);
      params.push(parseInt(categoryId));
    }
    if (q) {
      conditions.push(`(m.title ILIKE $${idx} OR d.username ILIKE $${idx})`);
      params.push(`%${q}%`);
      idx++;
    }
    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

    // Use subquery to avoid DISTINCT + ORDER BY conflict
    const query = `
      SELECT m.id, m.title, m.thumbnail_url, m.like_count,
        m.download_count, m.print_count, m.make_count, m.comment_count,
        m.has_mw_badge, m.category_path, m.released_at,
        d.username as designer_name, d.avatar_url as designer_avatar_url, d.is_verified
      FROM (
        SELECT DISTINCT m.id
        FROM models m
        LEFT JOIN designers d ON d.id = m.designer_id
        ${joinCat}
        ${where}
      ) ids
      JOIN models m ON m.id = ids.id
      LEFT JOIN designers d ON d.id = m.designer_id
      ORDER BY ${orderBy} NULLS LAST
      LIMIT $${idx++} OFFSET $${idx++}
    `;
    params.push(limit, offset);

    const countQuery = `
      SELECT COUNT(DISTINCT m.id) FROM models m
      LEFT JOIN designers d ON d.id = m.designer_id
      ${joinCat}
      ${where}
    `;

    const [dataRes, countRes] = await Promise.all([
      pool.query(query, params),
      pool.query(countQuery, params.slice(0, -2)),
    ]);

    const total = parseInt(countRes.rows[0].count);
    return { models: dataRes.rows, total, pages: Math.ceil(total / limit) };
  } catch (err) {
    console.error('DB error:', err.message);
    return { models: [], total: 0, pages: 0 };
  }
}


export default async function ModelsPage({ searchParams }) {
  const sp = await searchParams;
  const categoryId = sp?.cat || null;
  const sort = sp?.sort || 'trending';
  const q = sp?.q || '';
  const page = parseInt(sp?.page || '1');

  const [categories, { models, total, pages }] = await Promise.all([
    getCategories(),
    getModels({ categoryId, sort, q, page }),
  ]);

  return (
    <ModelsClient
      categories={categories}
      models={models}
      total={total}
      pages={pages}
      currentPage={page}
      activeCategoryId={categoryId}
      activeSort={sort}
      searchQuery={q}
    />
  );
}
