// StockCrab: single-threaded Fairy-Stockfish for the browser (GPL-3.0).

#ifndef STOCKCRAB_SINGLE_H_INCLUDED
#define STOCKCRAB_SINGLE_H_INCLUDED

#ifdef SC_SINGLE_THREAD

#include <string>

namespace Stockfish {

std::string sc_getline();

void sc_yield(bool force = false);

}

#endif // SC_SINGLE_THREAD

#endif // #ifndef STOCKCRAB_SINGLE_H_INCLUDED
