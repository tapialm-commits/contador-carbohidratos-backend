require('dotenv').config();
const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;

// Permite que tu frontend (en otro dominio) le hable a este backend.
// En producción, cambia el "*" por la URL exacta de tu frontend para más seguridad.
app.use(cors());
app.use(express.json());

// Ruta de salud, útil para verificar que el servidor está vivo (ej. en Render/Railway)
app.get('/', (req, res) => {
    res.json({ estado: 'ok', mensaje: 'Servidor del Contador de Carbohidratos funcionando.' });
});

app.post('/api/preguntar-ia', async (req, res) => {
    const alimento = (req.body.alimento || '').trim();

    if (!alimento) {
        return res.status(400).json({ error: 'Falta el campo "alimento".' });
    }

    if (!API_KEY) {
        console.error('GEMINI_API_KEY no está configurada en el servidor.');
        return res.status(500).json({ error: 'El servidor no tiene configurada la API Key.' });
    }

    try {
        const promptOculto = `Eres un asistente experto en nutrición para diabéticos. El usuario te preguntará por un alimento. Responde en una sola oración muy breve dando un estimado de carbohidratos en gramos para una porción estándar. Alimento: ${alimento}`;

        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${API_KEY}`;

        const respuestaGoogle = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: promptOculto }] }]
            })
        });

        const datos = await respuestaGoogle.json();

        if (datos.error) {
            console.error('Error devuelto por Gemini:', datos.error);
            return res.status(502).json({ error: datos.error.message || 'Error al consultar la IA.' });
        }

        const texto = datos?.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!texto) {
            console.error('Respuesta inesperada de Gemini:', JSON.stringify(datos));
            return res.status(502).json({ error: 'La IA no devolvió una respuesta válida (puede haber sido bloqueada por seguridad).' });
        }

        res.json({ respuesta: texto.trim() });

    } catch (error) {
        console.error('Error interno al contactar a Gemini:', error);
        res.status(500).json({ error: 'Error interno del servidor al conectar con la IA.' });
    }
});

app.listen(PORT, () => {
    console.log(`Servidor escuchando en el puerto ${PORT}`);
});
