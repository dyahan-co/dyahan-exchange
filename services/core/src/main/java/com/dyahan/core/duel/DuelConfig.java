package com.dyahan.core.duel;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;

@Configuration
public class DuelConfig {

  @Bean("duelClock")
  public Clock duelClock() {
    return Clock.systemUTC();
  }
}
