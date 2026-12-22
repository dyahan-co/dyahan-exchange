package com.dyahan.core.p2p;

public class P2POrderExpiredException extends RuntimeException {
  public P2POrderExpiredException() {
    super("Срок заявки истёк");
  }
}
