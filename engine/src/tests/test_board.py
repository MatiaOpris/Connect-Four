import unittest
from domain.board import Board

class TestBoard(unittest.TestCase):
    def setUp(self):
        self.board = Board()

    def test_init(self):
        rows, columns, user, empty = 7, 8, '1', '0'
        self.assertEqual(len(self.board._board), rows)
        self.assertEqual(len(self.board._board[0]), columns)
        self.assertEqual(self.board._board[0][1], 'A')
        self.assertEqual(self.board._board[1][0], user)
        self.assertEqual(self.board._board[1][1], empty)

    def test_initialize_board(self):
        user, empty = '1', '0'
        self.board._initialize_board()
        self.assertEqual(self.board._board[0][1], 'A')
        self.assertEqual(self.board._board[1][0], user)
        self.assertEqual(self.board._board[1][1], empty)

    def test_reset_board(self):
        user, empty = '1', '0'
        self.board._board[1][1] = user
        self.board.reset_board()
        self.assertEqual(self.board._board[1][1], empty)

if __name__ == '__main__':
    unittest.main()