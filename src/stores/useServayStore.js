import { create } from 'zustand';

const initialAnswers = Array(9).fill(-1);

const useServayStore = create((set, get) => ({
  questions: [
    'Little interest or pleasure in doing things?',
    'Feeling down, depressed, or hopeless?',
    'Trouble falling or staying asleep, or sleeping too much?',
    'Feeling tired or having little energy?',
    'Poor appetite or overeating?',
    'Feeling bad about yourself — or that you are a failure?',
    'Trouble concentrating on things, such as reading or watching TV?',
    'Moving or speaking so slowly that others could have noticed?',
    'Thoughts that you would be better off dead, or hurting yourself?',
  ],
  options: ['Not at all', 'Several days', 'More than half the days', 'Nearly every day'],
  answers: [...initialAnswers],
  currentIndex: 0,
  nextQuestion: () => set({ currentIndex: Math.min(get().currentIndex + 1, 8) }),
  setAnswer: (qno, ans) => {
    const updatedAnswers = [...get().answers];
    updatedAnswers[qno] = ans;
    set({ answers: updatedAnswers });
  },
  reset: () => set({ answers: [...initialAnswers], currentIndex: 0 }),
}));

export { useServayStore };
