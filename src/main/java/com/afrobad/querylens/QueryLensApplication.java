package com.afrobad.querylens;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;

@SpringBootApplication(exclude = {
	    DataSourceAutoConfiguration.class
	})
public class QueryLensApplication {

	public static void main(String[] args) {
		SpringApplication.run(QueryLensApplication.class, args);
	}

}
