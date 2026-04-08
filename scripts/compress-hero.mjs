import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import fs from 'fs/promises';
import 'dotenv/config';

async function compress() {
  console.log('[INFO] Iniciando corrección del LCP y compresión de imagen...');
  
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('ERROR: Missing Supabase credentials in .env');
    return;
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

  // 1. Recover standard URL
  const { data: dbData } = await supabase.from('site_config').select('value').eq('key', 'background_image').single();
  const currentUrl = dbData?.value || 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&q=80&w=2000';
  let cleanUrl = currentUrl.split('?')[0];
  if(cleanUrl.includes('MARTA_OPTIMIZADA')) {
     cleanUrl = 'https://images.unsplash.com/photo-1513364776144-60967b0f800f'; // Fallback per Lighthouse original finding if ruined
  }

  console.log(`[INFO] Descargando imagen original desde: ${cleanUrl}...`);
  const response = await fetch(cleanUrl + "?auto=format&fit=crop&q=80&w=2000"); // Request high-res to compress it ourselves
  if (!response.ok) {
    console.error(`ERROR obteniendo la imagen.`);
    return;
  }
  
  const buffer = Buffer.from(await response.arrayBuffer());
  console.log(`[INFO] Tamaño original: ${(buffer.length / 1024).toFixed(2)} KB.`);

  // 2. Compress WebP efficiently
  console.log(`[INFO] Comprimiendo a formato WEBP ultraligero...`);
  const optimizedBuffer = await sharp(buffer)
    .resize(1920, 1080, { fit: 'cover', withoutEnlargement: true })
    .webp({ quality: 65, effort: 6 }) 
    .toBuffer();
    
  console.log(`[INFO] Tamaño final optimizado: ${(optimizedBuffer.length / 1024).toFixed(2)} KB.`);

  // 3. Upload to Supabase Storage Bucket!
  const bucketName = 'product-images'; // Reusing standard bucket
  const filename = `hero-bg-opt-${Date.now()}.webp`;
  
  console.log(`[INFO] Subiendo a Supabase Storage: public/${bucketName}/${filename}...`);
  const { error: uploadError } = await supabase.storage
    .from(bucketName)
    .upload(filename, optimizedBuffer, {
      contentType: 'image/webp',
      cacheControl: '31536000',
      upsert: true
    });

  if (uploadError) {
    console.error('ERROR subiendo a Storage:', uploadError);
    return;
  }

  // 4. Update the DB correctly
  const { data: publicUrlData } = supabase.storage.from(bucketName).getPublicUrl(filename);
  const newUrl = publicUrlData.publicUrl;
  
  console.log(`[INFO] Actualizando site_config con nueva URL: ${newUrl}`);
  const { error: updateError } = await supabase
    .from('site_config')
    .update({ value: newUrl })
    .eq('key', 'background_image');
    
  if (updateError) {
    console.error('ERROR actualizando DB:', updateError);
    return;
  }

  console.log('[ÉXITO] 🎉 Imagen reemplazada en Producción. LCP completado.');
}

compress().catch(console.error);
