# martaDesigns Backend 🚀

Ecosistema backend de alto rendimiento construido con **NestJS**, diseñado para la escalabilidad y seguridad de nivel empresarial.

## 🛡️ Características de Seguridad
- **Cookies HTTP-Only**: Almacenamiento seguro de sesiones JWT para prevenir XSS.
- **Helmet**: Protección contra ataques de inyección y cabeceras maliciosas.
- **Rate Limiting**: Control de flujo para mitigar ataques de denegación de servicio (DoS).
- **Validation Pipes**: Tipado estricto y validación de DTOs en tiempo real.

## 🏗️ Arquitectura (Clean Architecture)
El proyecto sigue el patrón **Controller-Facade-Service**:
1. **Controllers**: Manejan las peticiones HTTP y la comunicación con el exterior.
2. **Facades**: Orquestan la lógica de diferentes servicios y desacoplan el controlador.
3. **Services**: Contienen la lógica pura de negocio.
4. **Common**: Helpers y utilidades compartidas.

## 🛠️ Tecnologías
- **Framework**: NestJS (Node.js)
- **Lenguaje**: TypeScript (Strict Mode)
- **Persistencia**: Supabase SDK
- **Validación**: Class-validator / Class-transformer

## 🚀 Instalación
```bash
npm install
npm run start:dev
```

## ⚙️ Variables de Entorno
Crea un archivo `.env` con:
- `SUPABASE_URL`: Tu URL de Supabase.
- `SUPABASE_KEY`: Tu Service Role Key (Server-side).
- `PORT`: Puerto de ejecución (Default: 3000).

---
Desarrollado con ❤️ para martaDesigns por Adrián Jiménez.
