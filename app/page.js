import pool from '../lib/db';
import HomeClient from './HomeClient';

const TABS = [
  { name: 'For You', slug: 'for-you' },
  { name: 'Trending', slug: 'trending' },
  { name: 'World Cup', slug: 'world-cup', icon: '🌍' },
  { name: 'Household', slug: 'household' },
  { name: 'Toys & Games', slug: 'toys-games' },
  { name: 'Tools', slug: 'tools' },
  { name: 'Hobby & DIY', slug: 'hobby-diy' },
  { name: '3D Printer', slug: '3d-printer' },
  { name: 'Art', slug: 'art' },
  { name: 'Miniatures', slug: 'miniatures' },
  { name: 'Props & Cosplays', slug: 'props-cosplays' },
  { name: 'Fashion', slug: 'fashion' },
  { name: 'Generative 3D Model', slug: 'generative-3d-model' },
];

// Demo data khi chưa có DB data
const DEMO_MODELS = [
  { id:1, title:"GT-R R34 Mini 'Kit Card' - A1 Mini, No Glue", designer_name:"Mr.Rod", designer_avatar_url:"", is_verified:true, thumbnail_url:"https://placehold.co/400x400/2d2d2d/white?text=GT-R+R34", download_count:1400, like_count:2400, has_mw_badge:true },
  { id:2, title:"Coolclip - Ice Pack Holder", designer_name:"industrieservice-stein", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/1a6b9c/white?text=Coolclip", download_count:6500, like_count:994, has_mw_badge:false },
  { id:3, title:"Modular Mini Golf Set", designer_name:"3D Paint Lab", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/e84855/white?text=Golf+Set", download_count:436, like_count:1500, has_mw_badge:true },
  { id:4, title:"Meccha Chameleon Characters - Set02 (Still No AI)", designer_name:"Mirkosa", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/f5a623/white?text=Chameleon", download_count:2600, like_count:2000, has_mw_badge:false },
  { id:5, title:"Articulated Pufferfish - Flexi", designer_name:"Wildflex", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/7b68ee/white?text=Pufferfish", download_count:1300, like_count:1600, has_mw_badge:false },
  { id:6, title:"Spirograph - easy and professional", designer_name:"H2Jack Concepts", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/333/white?text=Spirograph", download_count:1700, like_count:1300, has_mw_badge:true },
  { id:7, title:"Automatic Pet Water Dispenser – Fit Standard Bottle", designer_name:"Boleq98", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/5c8a3c/white?text=Pet+Water", download_count:938, like_count:1200, has_mw_badge:true },
  { id:8, title:"Universal Fan Ice Pack Holder – DIY AC (Only 60g!)", designer_name:"Flux", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/1a9cb0/white?text=Fan+Holder", download_count:1200, like_count:1000, has_mw_badge:false },
  { id:9, title:"Stitch / NO AMS", designer_name:"model lover", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/4169e1/white?text=Stitch", download_count:1000, like_count:1200, has_mw_badge:false },
  { id:10, title:"Universal Feeder – Push To Feed", designer_name:"3DRC_GRAPIX", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/8B4513/white?text=Feeder", download_count:452, like_count:1200, has_mw_badge:true },
  { id:11, title:"Headphone Stand with Cable Management", designer_name:"PrintDesigns", designer_avatar_url:"", is_verified:true, thumbnail_url:"https://placehold.co/400x400/2f4f4f/white?text=Headphone", download_count:3200, like_count:890, has_mw_badge:false },
  { id:12, title:"Flexi Rex - Articulated Dinosaur", designer_name:"DinoMaker", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/556b2f/white?text=Rex", download_count:8900, like_count:4500, has_mw_badge:true },
  { id:13, title:"Wall Mounted Phone Holder", designer_name:"SmartPrint", designer_avatar_url:"", is_verified:true, thumbnail_url:"https://placehold.co/400x400/8b0000/white?text=Phone+Hold", download_count:2100, like_count:670, has_mw_badge:false },
  { id:14, title:"Cable Management Box", designer_name:"CleanDesk", designer_avatar_url:"", is_verified:false, thumbnail_url:"https://placehold.co/400x400/483d8b/white?text=Cable+Box", download_count:5600, like_count:2100, has_mw_badge:false },
  { id:15, title:"Cute Octopus Planter Pot", designer_name:"GardenPrint", designer_avatar_url:"", is_verified:true, thumbnail_url:"https://placehold.co/400x400/20b2aa/white?text=Octopus", download_count:1800, like_count:3400, has_mw_badge:true },
];

async function getModels(tab = 'trending', page = 1) {
  const limit = 30;
  const offset = (page - 1) * limit;
  try {
    let query, params;
    if (tab === 'trending' || tab === 'for-you') {
      query = `
        SELECT m.id, m.title, m.thumbnail_url, m.like_count, m.download_count,
          m.has_mw_badge, m.crawled_at,
          d.username as designer_name, d.avatar_url as designer_avatar_url, d.is_verified
        FROM models m LEFT JOIN designers d ON d.id = m.designer_id
        ORDER BY (COALESCE(m.like_count,0) + COALESCE(m.download_count,0)*0.5) DESC NULLS LAST
        LIMIT $1 OFFSET $2`;
      params = [limit, offset];
    } else {
      const tabName = TABS.find(t => t.slug === tab)?.name || tab;
      query = `
        SELECT m.id, m.title, m.thumbnail_url, m.like_count, m.download_count,
          m.has_mw_badge, m.released_at,
          d.username as designer_name, d.avatar_url as designer_avatar_url, d.is_verified
        FROM (
          SELECT DISTINCT m.id FROM models m
          LEFT JOIN model_categories mc ON mc.model_id = m.id
          LEFT JOIN categories c ON c.id = mc.category_id
          WHERE LOWER(c.slug)=LOWER($3) OR c.name ILIKE $4
        ) ids
        JOIN models m ON m.id = ids.id
        LEFT JOIN designers d ON d.id = m.designer_id
        ORDER BY COALESCE(m.like_count,0) DESC NULLS LAST
        LIMIT $1 OFFSET $2`;
      params = [limit, offset, tab, `%${tabName}%`];
    }
    const res = await pool.query(query, params);
    const cnt = await pool.query(`SELECT COUNT(*) FROM models`);
    const total = parseInt(cnt.rows[0].count);
    return { models: res.rows, total, pages: Math.ceil(total / limit), isDemo: false };
  } catch (err) {
    return { models: DEMO_MODELS, total: DEMO_MODELS.length, pages: 1, isDemo: true };
  }
}

export default async function HomePage({ searchParams }) {
  const sp = await searchParams;
  const tab = sp?.tab || 'trending';
  const page = parseInt(sp?.page || '1');
  const { models, total, pages, isDemo } = await getModels(tab, page);
  return <HomeClient models={models} tabs={TABS} activeTab={tab} total={total} pages={pages} currentPage={page} isDemo={isDemo} />;
}
