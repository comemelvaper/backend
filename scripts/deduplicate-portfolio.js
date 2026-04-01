require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Faltan variables de entorno (SUPABASE_URL, SUPABASE_KEY/SUPABASE_SERVICE_ROLE_KEY)");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function deduplicate() {
  console.log("Obteniendo portfolio_items...");
  const { data: items, error } = await supabase
    .from('portfolio_items')
    .select('*')
    .order('created_at', { ascending: true }); // Conservamos el más antiguo

  if (error) {
    console.error("Error al obtener items:", error);
    process.exit(1);
  }

  console.log(`Se encontraron ${items.length} items en total.`);

  const seenUrls = new Set();
  const toDelete = [];
  const toKeep = [];

  for (const item of items) {
    if (seenUrls.has(item.image_url)) {
      toDelete.push(item);
    } else {
      seenUrls.add(item.image_url);
      toKeep.push(item);
    }
  }

  console.log(`Imágenes únicas: ${toKeep.length}`);
  console.log(`Duplicados a eliminar: ${toDelete.length}`);

  if (toDelete.length > 0) {
    console.log("Procediendo a eliminar los items duplicados...");
    // Eliminar por id
    const idsToDelete = toDelete.map(item => item.id);
    
    // Lo hacemos en lotes pequeños o de uno en uno
    for (const id of idsToDelete) {
      const { error: delError } = await supabase
        .from('portfolio_items')
        .delete()
        .eq('id', id);
        
      if (delError) {
        console.error(`Error al eliminar ID ${id}:`, delError);
      } else {
        console.log(`Eliminado duplicado con ID: ${id}`);
      }
    }
    console.log("Proceso de eliminación finalizado.");
  } else {
    console.log("No se encontraron imágenes duplicadas por URL.");
  }
}

deduplicate();
