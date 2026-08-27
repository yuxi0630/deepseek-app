import mongoose from "mongoose";

const ChatSchema = new mongoose.Schema({
  name: { type: String, required: true },
  messages: [
    {
      role: {
        type: String,
        required: [true, 'Message role is required'],
        validate: {
          validator: (v) => typeof v === 'string',
          message: 'Message role must be a string'
        }
      },
      content: {
        type: String,
        required: [true, 'Message content is required'],
        validate: {
          validator: (v) => typeof v === 'string',
          message: 'Message content must be a string'
        },
        default: ''
      },
      timestamp: {
        type: Number,
        required: [true, 'Message timestamp is required'],
        validate: {
          validator: (v) => typeof v === 'number' && !Number.isNaN(v),
          message: 'Message timestamp must be a valid number'
        }
      },
    },
  ],
  userId: { type: String, required: true }
},
  { timestamps: true }
);

const Chat = mongoose.models.Chat || mongoose.model("Chat", ChatSchema);

export default Chat;
