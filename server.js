require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Usuario = require('./Usuario');

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;
const JWT_SECRET = process.env.JWT_SECRET;
const MONGODB_URI = process.env.MONGODB_URI;

// Permite que tu frontend (en otro dominio) le hable a este backend.
// En producción, cambia el "*" por la URL exacta de tu frontend para más seguridad.
app.use(cors());
app.use(express.json());

// Conexión a la base de datos
if (MONGODB_URI) {
    mongoose.connect(MONGODB_URI)
        .then(() => console.log('Conectado a MongoDB correctamente.'))
        .catch((error) => console.error('Error al conectar a MongoDB:', error.message));
} else {
    console.warn('⚠️  MONGODB_URI no está configurada. El login y registro no van a funcionar hasta que la agregues.');
}

// Ruta de salud, útil para verificar que el servidor está vivo (ej. en Render/Railway)
app.get('/', (req, res) => {
    res.json({ estado: 'ok', mensaje: 'Servidor del Contador de Carbohidratos funcionando.' });
});

// ---> REGISTRO DE USUARIO NUEVO <---
app.post('/api/registro', async (req, res) => {
    const usuario = (req.body.usuario || '').trim().toLowerCase();
    const contrasena = req.body.contrasena || '';

    if (!MONGODB_URI) {
        return res.status(500).json({ error: 'La base de datos no está configurada en el servidor.' });
    }
    if (usuario.length < 3) {
        return res.status(400).json({ error: 'El nombre de usuario debe tener al menos 3 caracteres.' });
    }
    if (contrasena.length < 6) {
        return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    }

    try {
        const existente = await Usuario.findOne({ usuario });
        if (existente) {
            return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
        }

        // Nunca se guarda la contraseña real, solo su "hash" (una versión cifrada e irreversible)
        const contrasenaHash = await bcrypt.hash(contrasena, 10);
        const nuevoUsuario = await Usuario.create({ usuario, contrasenaHash });

        const token = jwt.sign({ id: nuevoUsuario._id, usuario: nuevoUsuario.usuario }, JWT_SECRET, { expiresIn: '30d' });
        res.status(201).json({ token, usuario: nuevoUsuario.usuario, ratio: nuevoUsuario.ratio, alimentosPersonalizados: nuevoUsuario.alimentosPersonalizados });

    } catch (error) {
        console.error('Error al registrar usuario:', error);
        res.status(500).json({ error: 'Error interno al crear la cuenta.' });
    }
});

// ---> INICIO DE SESIÓN <---
app.post('/api/login', async (req, res) => {
    const usuario = (req.body.usuario || '').trim().toLowerCase();
    const contrasena = req.body.contrasena || '';

    if (!MONGODB_URI) {
        return res.status(500).json({ error: 'La base de datos no está configurada en el servidor.' });
    }

    try {
        const usuarioEncontrado = await Usuario.findOne({ usuario });
        if (!usuarioEncontrado) {
            return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        }

        const coincide = await bcrypt.compare(contrasena, usuarioEncontrado.contrasenaHash);
        if (!coincide) {
            return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        }

        const token = jwt.sign({ id: usuarioEncontrado._id, usuario: usuarioEncontrado.usuario }, JWT_SECRET, { expiresIn: '30d' });
        res.json({ token, usuario: usuarioEncontrado.usuario, ratio: usuarioEncontrado.ratio, alimentosPersonalizados: usuarioEncontrado.alimentosPersonalizados });

    } catch (error) {
        console.error('Error al iniciar sesión:', error);
        res.status(500).json({ error: 'Error interno al iniciar sesión.' });
    }
});

// Middleware que verifica el token (protege rutas que requieren estar logueado)
function verificarToken(req, res, next) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace('Bearer ', '');

    if (!token) {
        return res.status(401).json({ error: 'No has iniciado sesión.' });
    }

    try {
        req.usuarioActual = jwt.verify(token, JWT_SECRET);
        next();
    } catch (error) {
        return res.status(401).json({ error: 'Tu sesión expiró, inicia sesión de nuevo.' });
    }
}

// ---> GUARDAR EL RATIO DEL USUARIO (para que lo recuerde la próxima vez) <---
app.post('/api/guardar-ratio', verificarToken, async (req, res) => {
    const ratio = parseFloat(req.body.ratio);
    if (isNaN(ratio) || ratio <= 0) {
        return res.status(400).json({ error: 'Ratio inválido.' });
    }

    try {
        await Usuario.findByIdAndUpdate(req.usuarioActual.id, { ratio });
        res.json({ estado: 'ok' });
    } catch (error) {
        console.error('Error al guardar ratio:', error);
        res.status(500).json({ error: 'No se pudo guardar el ratio.' });
    }
});

// ---> OBTENER EL PERFIL COMPLETO (usado cuando ya había una sesión guardada en el dispositivo) <---
app.get('/api/perfil', verificarToken, async (req, res) => {
    try {
        const usuarioActual = await Usuario.findById(req.usuarioActual.id);
        if (!usuarioActual) {
            return res.status(404).json({ error: 'Usuario no encontrado.' });
        }
        res.json({
            usuario: usuarioActual.usuario,
            ratio: usuarioActual.ratio,
            alimentosPersonalizados: usuarioActual.alimentosPersonalizados
        });
    } catch (error) {
        console.error('Error al obtener perfil:', error);
        res.status(500).json({ error: 'No se pudo cargar tu perfil.' });
    }
});

// ---> GUARDAR UN ALIMENTO NUEVO EN EL CATÁLOGO PERSONAL DEL USUARIO <---
app.post('/api/guardar-alimento', verificarToken, async (req, res) => {
    const nombre = (req.body.nombre || '').trim();
    const carbohidratos = parseFloat(req.body.carbohidratos);
    const categoria = (req.body.categoria || '').trim();

    if (!nombre || isNaN(carbohidratos) || carbohidratos < 0 || !categoria) {
        return res.status(400).json({ error: 'Datos del alimento inválidos.' });
    }

    try {
        const usuarioActualizado = await Usuario.findByIdAndUpdate(
            req.usuarioActual.id,
            { $push: { alimentosPersonalizados: { nombre, carbohidratos, categoria } } },
            { new: true }
        );
        res.json({ estado: 'ok', alimentosPersonalizados: usuarioActualizado.alimentosPersonalizados });
    } catch (error) {
        console.error('Error al guardar alimento:', error);
        res.status(500).json({ error: 'No se pudo guardar el alimento.' });
    }
});
function esperar(milisegundos) {
    return new Promise((resolve) => setTimeout(resolve, milisegundos));
}

app.post('/api/preguntar-ia', async (req, res) => {
    const alimento = (req.body.alimento || '').trim();

    if (!alimento) {
        return res.status(400).json({ error: 'Falta el campo "alimento".' });
    }

    if (!API_KEY) {
        console.error('GEMINI_API_KEY no está configurada en el servidor.');
        return res.status(500).json({ error: 'El servidor no tiene configurada la API Key.' });
    }

    const promptOculto = `Eres un asistente experto en nutrición para diabéticos. El usuario te preguntará por un alimento. Responde en una sola oración muy breve dando un estimado de carbohidratos en gramos para una porción estándar. Alimento: ${alimento}`;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${API_KEY}`;

    const MAXIMO_INTENTOS = 3;
    let ultimoError = null;

    for (let intento = 1; intento <= MAXIMO_INTENTOS; intento++) {
        try {
            const respuestaGoogle = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: promptOculto }] }]
                })
            });

            const datos = await respuestaGoogle.json();

            // "503" o mensajes de "sobrecargado / high demand" -> vale la pena reintentar.
            // Otros errores (ej. API Key inválida) no se arreglan reintentando, se responde de una vez.
            const pareceSobrecarga = datos.error && (
                respuestaGoogle.status === 503 ||
                /overloaded|high demand|unavailable/i.test(datos.error.message || '')
            );

            if (datos.error) {
                console.error(`Intento ${intento}: error de Gemini:`, datos.error.message);
                ultimoError = datos.error.message || 'Error al consultar la IA.';

                if (pareceSobrecarga && intento < MAXIMO_INTENTOS) {
                    await esperar(intento * 1000); // espera 1s, luego 2s, antes de reintentar
                    continue;
                }
                return res.status(502).json({ error: ultimoError, sobrecargado: pareceSobrecarga });
            }

            const texto = datos?.candidates?.[0]?.content?.parts?.[0]?.text;

            if (!texto) {
                console.error('Respuesta inesperada de Gemini:', JSON.stringify(datos));
                return res.status(502).json({ error: 'La IA no devolvió una respuesta válida (puede haber sido bloqueada por seguridad).' });
            }

            return res.json({ respuesta: texto.trim() });

        } catch (error) {
            console.error(`Intento ${intento}: error interno al contactar a Gemini:`, error);
            ultimoError = 'Error interno del servidor al conectar con la IA.';
            if (intento < MAXIMO_INTENTOS) {
                await esperar(intento * 1000);
            }
        }
    }

    res.status(500).json({ error: ultimoError, sobrecargado: true });
});

app.listen(PORT, () => {
    console.log(`Servidor escuchando en el puerto ${PORT}`);
});
