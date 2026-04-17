# Runbook: Image Optimization Rollback

## Cuándo hacer rollback

- Spike de errores 400 en `/upload/*` o `/admin/upload*` en Sentry.
- Uploads fallando para clientes en producción (mensajes de WhatsApp, Marta lo reporta).
- Formato/calidad de imágenes inesperado post-deploy (verificar comparando Supabase bucket antes/después).
- Procesamiento demasiado lento (timeouts en Railway > 30s en endpoints de upload).

## Rollback inmediato — sin redeploy

El interceptor lee `IMAGE_OPTIMIZATION_ENABLED` en runtime. Cambiar la variable en Railway apaga la optimización en segundos:

```bash
# Vía Railway MCP (desde Claude Code)
# set-variables IMAGE_OPTIMIZATION_ENABLED=false en el servicio marta-web-back

# Vía Railway CLI
railway variables set IMAGE_OPTIMIZATION_ENABLED=false
```

## Verificación de rollback activo

Buscar en los logs de Railway la siguiente línea:

```
WARN  ImageOptimizationInterceptor — IMAGE_OPTIMIZATION_ENABLED=false — passthrough (upload NOT optimized)
```

Si aparece por cada upload → el bypass está activo. Los archivos se suben sin procesar.

## Restore — volver a habilitar

```bash
railway variables set IMAGE_OPTIMIZATION_ENABLED=true
```

Verificar en logs que ya NO aparece el warning de passthrough.

## Diagnóstico de causa raíz

Si el problema es formato exótico (HDR, CMYK, 16-bit):
1. Pedir el archivo original a la usuaria.
2. Correr localmente: `node -e "require('sharp')('file.jpg').webp().toBuffer().then(b => console.log('ok', b.length)).catch(e => console.error(e.message))"`.
3. Si sharp falla → reportar en ERRORS.md + abrir issue para ampliar el bypass o pre-convertir.

## Archivos involucrados

- `src/common/interceptors/image-optimization.interceptor.ts` — lógica principal
- `src/common/image-profiles.ts` — perfiles por bucket
- `src/common/decorators/image-bucket.decorator.ts` — metadato de ruta
- `src/common/common.module.ts` — provider registration
