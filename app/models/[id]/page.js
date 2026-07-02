import pool from '../../../lib/db';
import ModelDetailClient from './ModelDetailClient';
import { notFound } from 'next/navigation';

async function getModel(id) {
  try {
    const res = await pool.query(`
      SELECT m.*,
        d.username as designer_name, d.avatar_url as designer_avatar_url,
        d.is_verified, d.profile_url as designer_profile_url
      FROM models m
      LEFT JOIN designers d ON d.id = m.designer_id
      WHERE m.id = $1
    `, [id]);
    return res.rows[0] || null;
  } catch(e) {
    console.error(e.message);
    return null;
  }
}

async function getImages(modelId) {
  try {
    const res = await pool.query(`
      SELECT * FROM model_images WHERE model_id = $1 ORDER BY position ASC
    `, [modelId]);
    return res.rows;
  } catch(e) { return []; }
}

async function getPrintProfiles(modelId) {
  try {
    const res = await pool.query(`
      SELECT * FROM print_profiles WHERE model_id = $1 ORDER BY position ASC
    `, [modelId]);
    return res.rows;
  } catch(e) { return []; }
}

async function getRelated(modelId, categoryPath) {
  try {
    const res = await pool.query(`
      SELECT m.id, m.title, m.thumbnail_url, m.like_count, m.download_count,
        d.username as designer_name, d.avatar_url as designer_avatar_url, d.is_verified
      FROM models m
      LEFT JOIN designers d ON d.id = m.designer_id
      WHERE m.id != $1
      ORDER BY m.like_count DESC NULLS LAST
      LIMIT 10
    `, [modelId]);
    return res.rows;
  } catch(e) { return []; }
}

export async function generateMetadata({ params }) {
  const { id } = await params;
  const model = await getModel(id);
  if (!model) return { title: 'Model Not Found - in3D' };
  return {
    title: `${model.title} - in3D`,
    description: model.description?.substring(0, 160) || `3D model: ${model.title}`,
    openGraph: { images: [model.thumbnail_url] },
  };
}

export default async function ModelDetailPage({ params }) {
  const { id } = await params;
  const model = await getModel(id);
  if (!model) notFound();

  const [images, printProfiles, related] = await Promise.all([
    getImages(model.id),
    getPrintProfiles(model.id),
    getRelated(model.id, model.category_path),
  ]);

  // Merge thumbnail as first image if not already in images
  const allImages = images.length > 0 ? images : (model.thumbnail_url ? [{ url: model.thumbnail_url, is_main: true }] : []);

  return (
    <ModelDetailClient
      model={model}
      images={allImages}
      printProfiles={printProfiles}
      related={related}
    />
  );
}
