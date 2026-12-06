// Video: HONEST endpoint. Video generation is NOT connected — there is no
// video model wired up, and this route never pretends otherwise. It returns
// a written video plan outline the user can follow or hand to a video tool.
const express = require('express');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', (req, res) => {
  res.json({
    connected: false,
    message: 'Video generation is not connected yet',
    plan: {
      title: 'How to make your video with Fulo.AI (plan)',
      steps: [
        '1. Write your idea in one line — what should happen in the video, and who or what is in it.',
        '2. Pick a length (10–30 seconds works best for a first video) and a style: realistic, cinematic, cartoon, or vintage.',
        '3. Describe the opening shot, the middle action, and the ending shot — three clear scenes.',
        '4. Add sound: describe the mood (calm, dramatic, funny) and any key sound effects.',
        '5. When video generation is connected, Fulo.AI will turn this plan into video clips of at least 10 seconds each and join them together.',
      ],
      note: 'For now, use this plan with any video tool you like, or wait for video generation to be connected to Fulo.AI. No video file is produced by this endpoint.',
      rustRestorationExample: {
        title: 'Reborn Relics rust-restoration dipping video',
        steps: [
          'Same exact object, same factory, same background, same tank, same yellow crane and chains throughout — no design change.',
          'Vertical 9:16, about 25–28 seconds, one smooth dip only.',
          'Water churns fully as the object is lowered; underwater it turns fully murky brown.',
          'Clean reveal with a deep boom/whoosh; industrial sound only, no music.',
        ],
      },
    },
  });
});

module.exports = router;
