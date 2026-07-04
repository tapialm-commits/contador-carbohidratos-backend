const mongoose = require('mongoose');

const esquemaUsuario = new mongoose.Schema({
    usuario: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true,
        minlength: 3
    },
    contrasenaHash: {
        type: String,
        required: true
    },
    ratio: {
        // Guardamos el último ratio que usó, para que no tenga que escribirlo cada vez que entra
        type: Number,
        default: 8
    },
    alimentosPersonalizados: {
        // Los alimentos que el usuario agrega con "+ Crear Alimento" se guardan aquí para siempre
        type: [
            {
                nombre: { type: String, required: true },
                carbohidratos: { type: Number, required: true },
                categoria: { type: String, required: true }
            }
        ],
        default: []
    },
    fechaCreacion: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Usuario', esquemaUsuario);
