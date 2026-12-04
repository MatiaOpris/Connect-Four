class Board:
    def __init__(self):
        self._columns = 8
        self._rows = 7
        self._board = [[' ' for _ in range(self._columns)] for _ in range(self._rows)]
        self._initialize_board()

    def _initialize_board(self):
        for column in range(1, self._columns):
            self._board[0][column] = chr(ord('A') + column - 1)

        for row in range(1, self._rows):
            self._board[row][0] = str(row)

        empty = '0'
        for row in range(1, self._rows):
            for column in range(1, self._columns):
                self._board[row][column] = empty

    def reset_board(self):
        self._initialize_board()
        return self._board
